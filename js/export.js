/**
 * js/export.js
 * Komplettes Export-, Druck- & Versand-Modul für Leistungsnachweis 13-12-26 Cloud
 * Enthält:
 *  - Excel-Export (.xlsx via ExcelJS inkl. Logo, Stammdaten, Positionen, Kalkulation, Unterschriften & Fotos)
 *  - Word-Export (.docx via docx.js inkl. Briefkopf, Zeiten-Modi, Kalkulation, Unterschriften & Fotos)
 *  - DIN-A4 Druckansicht-Vorbereitung
 *  - Ausgabe- & Versand-Center (Hub), WhatsApp, E-Mail, Web Share API & Foto-ZIP/JPG-Download
 */

(function () {
  "use strict";

  // ============================================================================
  // 1. HILFSFUNKTIONEN (inkl. calcWrappedLines)
  // ============================================================================

  /**
   * Berechnet die benötigte Zeilenanzahl für mehrzeiligen Text in einer Excel-Zelle
   * anhand der Spaltenbreite und manueller Zeilenumbrüche (\n).
   */
  function calcWrappedLines(text, colWidth = 30) {
    if (text === null || text === undefined) return 1;
    const str = String(text).trim();
    if (!str) return 1;

    const effectiveWidth = Math.max(8, colWidth - 3);
    const paragraphs = str.split(/\r?\n/);
    let totalLines = 0;

    for (const para of paragraphs) {
      if (para.length === 0) {
        totalLines += 1;
      } else {
        totalLines += Math.ceil(para.length / effectiveWidth);
      }
    }

    return Math.max(1, totalLines);
  }

  function formatGermanDate(isoDate) {
    if (!isoDate) return "--.--.----";
    const parts = String(isoDate).split("-");
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
    return isoDate;
  }

  function sanitizeFilename(name) {
    return String(name || "Beleg")
      .replace(/[\/\\:*?"<>|]/g, "_")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "")
      .substring(0, 60);
  }

  function formatCurrency(val) {
    const num = Number(val) || 0;
    return num.toLocaleString("de-DE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + " €";
  }

  function formatDecimalHours(minutes) {
    const hrs = (Number(minutes) || 0) / 60;
    return hrs.toLocaleString("de-DE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatHHMM(minutes) {
    const total = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  function parseTimeToMinutes(timeStr) {
    if (!timeStr || typeof timeStr !== "string" || !timeStr.includes(":")) return null;
    const [hStr, mStr] = timeStr.split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }

  function computePositionMinutes(pos, round15 = false) {
    if (typeof window.calculatePositionMinutes === "function") {
      return window.calculatePositionMinutes(pos, round15);
    }
    const start = parseTimeToMinutes(pos?.start);
    const end = parseTimeToMinutes(pos?.end);
    if (start === null || end === null) return 0;
    let diff = end - start;
    if (diff < 0) diff += 24 * 60;
    const pause = Math.max(0, parseInt(pos?.pause, 10) || 0);
    let net = Math.max(0, diff - pause);
    if (round15 && net > 0) {
      net = Math.ceil(net / 15) * 15;
    }
    return net;
  }

  function notify(msg, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(msg, type);
    } else {
      console.log(`[${type.toUpperCase()}] ${msg}`);
    }
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * Konvertiert beliebige Bilder (PNG, JPG, WebP, SVG Data-URL) sicher in ein PNG/JPEG-Base64-Objekt,
   * damit ExcelJS und docx.js nie an ungültigen Formaten scheitern.
   */
  async function normalizeImageForOffice(dataUrl, preferredType = "png") {
    if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
      return null;
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 400;
          const h = img.naturalHeight || img.height || 300;
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));

          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");

          if (preferredType === "jpeg") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, targetW, targetH);
          }

          ctx.drawImage(img, 0, 0, targetW, targetH);
          const mime = preferredType === "jpeg" ? "image/jpeg" : "image/png";
          const outDataUrl = canvas.toDataURL(mime, 0.88);
          const base64 = outDataUrl.split(",")[1];
          resolve({
            base64,
            dataUrl: outDataUrl,
            extension: preferredType === "jpeg" ? "jpeg" : "png",
            width: targetW,
            height: targetH,
          });
        } catch (err) {
          console.warn("Bildkonvertierung fehlgeschlagen:", err);
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  // ============================================================================
  // 2. AKTUELLEN BELEG-ZUSTAND AUS DOM / APP-STATE SAMMELN
  // ============================================================================

  function getActiveReportSnapshot() {
    if (typeof window.collectCurrentReportData === "function") {
      return window.collectCurrentReportData();
    }

    const state = window.appState || window.state || {};
    const company = state.company || JSON.parse(localStorage.getItem("ln_company_v1") || "null") || {
      name: "Schreinerei Edwin Felten",
      street: "Auf der Redoute 8",
      city: "D - 54296 Trier-Kernscheid",
      phone: "+49(0)651-16770",
      mobile: "+49(0)171-6998550",
      email: "Schreinerei-Felten@t-online.de",
      extra: "",
      logoDataUrl: "",
    };

    const billing = state.billing || JSON.parse(localStorage.getItem("ln_billing_v1") || "null") || {
      meister: 65,
      geselle: 50,
      azubi: 40,
      pauschale: 25,
      vatRate: 19,
      travelFlat: 25,
      kmRate: 0.5,
    };

    const docId =
      document.getElementById("header-doc-id-badge")?.textContent?.trim() ||
      state.currentReport?.id ||
      "2026-001";

    const kunde = document.getElementById("input-kunde")?.value?.trim() || "";
    const projekt = document.getElementById("input-projekt")?.value?.trim() || "";
    const datum = document.getElementById("input-datum")?.value || new Date().toISOString().slice(0, 10);
    const adresse = document.getElementById("input-adresse")?.value?.trim() || "";
    const round15 = Boolean(document.getElementById("toggle-round-15")?.checked);

    const hubModal = document.getElementById("output-hub-modal");
    const hubOpen = hubModal && !hubModal.classList.contains("hidden");
    const showPrices = hubOpen
      ? Boolean(document.getElementById("hub-toggle-prices")?.checked)
      : Boolean(document.getElementById("toggle-show-prices")?.checked);

    const timeMode = window.currentOutputTimeMode || "full";

    const positions = Array.isArray(state.positions)
      ? state.positions
      : Array.isArray(state.currentReport?.positions)
      ? state.currentReport.positions
      : [];

    const photos = Array.isArray(state.photos)
      ? state.photos
      : Array.isArray(state.currentReport?.photos)
      ? state.currentReport.photos
      : [];

    const sigContractorCanvas = document.getElementById("sig-canvas-contractor");
    const sigCustomerCanvas = document.getElementById("sig-canvas-customer");

    const sigContractorData =
      state.signatures?.contractor ||
      (sigContractorCanvas && !isCanvasBlank(sigContractorCanvas) ? sigContractorCanvas.toDataURL("image/png") : "");
    const sigCustomerData =
      state.signatures?.customer ||
      (sigCustomerCanvas && !isCanvasBlank(sigCustomerCanvas) ? sigCustomerCanvas.toDataURL("image/png") : "");

    const sigPlaceContractor = document.getElementById("input-sig-place-contractor")?.value?.trim() || "";
    const sigPlaceCustomer = document.getElementById("input-sig-place-customer")?.value?.trim() || "";

    const travelCost = parseFloat(document.getElementById("input-bill-travel")?.value) || 0;
    const materialCost = parseFloat(document.getElementById("input-bill-material-cost")?.value) || 0;

    return {
      docId,
      kunde,
      projekt,
      datum,
      adresse,
      round15,
      showPrices,
      timeMode,
      company,
      billing,
      positions,
      photos,
      sigContractorData,
      sigCustomerData,
      sigPlaceContractor,
      sigPlaceCustomer,
      travelCost,
      materialCost,
    };
  }

  function isCanvasBlank(canvas) {
    try {
      const ctx = canvas.getContext("2d");
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] !== 0) return false;
      }
      return true;
    } catch {
      return true;
    }
  }

  function getRateForQualification(qual, billing) {
    const q = String(qual || "Geselle").toLowerCase();
    if (q.includes("meister")) return Number(billing.meister) || 65;
    if (q.includes("azubi") || q.includes("auszubild")) return Number(billing.azubi) || 40;
    if (q.includes("pausch")) return Number(billing.pauschale) || 25;
    return Number(billing.geselle) || 50;
  }

  function calculateTotals(report) {
    let totalMinutes = 0;
    let laborNet = 0;

    const enrichedPositions = (report.positions || []).map((pos, idx) => {
      const mins = computePositionMinutes(pos, report.round15);
      const hours = mins / 60;
      const qual = pos.qualification || pos.qualifikation || "Geselle";
      const rate = getRateForQualification(qual, report.billing);
      const isFlat = String(qual).toLowerCase().includes("pausch");
      const lineNet = isFlat ? rate : hours * rate;

      totalMinutes += mins;
      laborNet += lineNet;

      return {
        index: idx + 1,
        start: pos.start || "",
        end: pos.end || "",
        pause: parseInt(pos.pause, 10) || 0,
        minutes: mins,
        hhmm: formatHHMM(mins),
        decimalHours: formatDecimalHours(mins),
        qualification: qual,
        rate,
        lineNet,
        task: pos.task || pos.taetigkeit || "",
        material: pos.material || "",
        notes: pos.notes || pos.sonstiges || "",
      };
    });

    const extrasNet = (Number(report.travelCost) || 0) + (Number(report.materialCost) || 0);
    const totalNet = laborNet + extrasNet;
    const vatRate = Number(report.billing?.vatRate ?? 19);
    const vatAmount = totalNet * (vatRate / 100);
    const totalGross = totalNet + vatAmount;

    return {
      positions: enrichedPositions,
      totalMinutes,
      totalHHMM: formatHHMM(totalMinutes),
      totalDecimal: formatDecimalHours(totalMinutes),
      laborNet,
      extrasNet,
      totalNet,
      vatRate,
      vatAmount,
      totalGross,
    };
  }

  // ============================================================================
  // 3. EXCEL-EXPORT (.XLSX VIA EXCELJS)
  // ============================================================================

  async function createExcelBufferAndFilename(reportOverride = null) {
    if (typeof window.ExcelJS === "undefined") {
      throw new Error("ExcelJS-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen.");
    }

    const report = reportOverride || getActiveReportSnapshot();
    const totals = calculateTotals(report);
    const germanDate = formatGermanDate(report.datum);

    const workbook = new window.ExcelJS.Workbook();
    workbook.creator = report.company?.name || "Leistungsnachweis App";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Leistungsnachweis", {
      pageSetup: {
        paperSize: 9, // DIN A4
        orientation: "landscape",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    // Spaltenbreiten definieren (A bis I / J)
    const showPrices = Boolean(report.showPrices);
    const colWidths = showPrices
      ? [7, 11, 11, 11, 13, 16, 36, 28, 22, 15]
      : [7, 11, 11, 11, 13, 16, 38, 30, 24];

    sheet.columns = colWidths.map((w) => ({ width: w }));
    const lastColLetter = showPrices ? "J" : "I";

    // Farbpalette
    const navyFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
    const subHeaderFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
    const zebraFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
    const totalFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
    const thinBorder = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };

    // --- Briefkopf ---
    sheet.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = sheet.getCell("A1");
    titleCell.value = `LEISTUNGSNACHWEIS  •  Beleg-Nr. ${report.docId}`;
    titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
    titleCell.fill = navyFill;
    titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    sheet.getRow(1).height = 30;

    // Firmendaten links & Belegdatum rechts
    sheet.mergeCells("A2:F2");
    sheet.getCell("A2").value = `${report.company.name || ""}  |  ${report.company.street || ""}, ${report.company.city || ""}`;
    sheet.getCell("A2").font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF1E293B" } };

    sheet.mergeCells(`G2:${lastColLetter}2`);
    sheet.getCell("G2").value = `Datum: ${germanDate}   |   Tel.: ${report.company.phone || "-"}`;
    sheet.getCell("G2").font = { name: "Calibri", size: 10, color: { argb: "FF334155" } };
    sheet.getCell("G2").alignment = { horizontal: "right" };
    sheet.getRow(2).height = 20;

    // Firmenlogo einbetten (falls vorhanden)
    if (report.company.logoDataUrl) {
      const logoImg = await normalizeImageForOffice(report.company.logoDataUrl, "png");
      if (logoImg) {
        const logoId = workbook.addImage({
          base64: logoImg.base64,
          extension: "png",
        });
        sheet.addImage(logoId, {
          tl: { col: showPrices ? 8.8 : 7.8, row: 0.1 },
          ext: { width: 85, height: 42 },
        });
      }
    }

    // --- Auftragsdaten-Block ---
    let rowIdx = 4;
    const metaRows = [
      ["Kunde / Auftraggeber:", report.kunde || "-", "Datum:", germanDate],
      ["Projekt / Bauvorhaben:", report.projekt || "-", "Beleg-Nr.:", report.docId],
      ["Einsatzort / Adresse:", report.adresse || "-", "Rundung:", report.round15 ? "15 Min. (0,25 h)" : "Minutengenau"],
    ];

    metaRows.forEach(([lbl1, val1, lbl2, val2]) => {
      const r = sheet.getRow(rowIdx);
      sheet.mergeCells(`A${rowIdx}:B${rowIdx}`);
      sheet.mergeCells(`C${rowIdx}:F${rowIdx}`);
      sheet.mergeCells(`H${rowIdx}:${lastColLetter}${rowIdx}`);

      r.getCell("A").value = lbl1;
      r.getCell("A").font = { bold: true, size: 10, color: { argb: "FF475569" } };
      r.getCell("C").value = val1;
      r.getCell("C").font = { bold: true, size: 10, color: { argb: "FF0F172A" } };
      r.getCell("C").alignment = { wrapText: true, vertical: "middle" };

      r.getCell("G").value = lbl2;
      r.getCell("G").font = { bold: true, size: 10, color: { argb: "FF475569" } };
      r.getCell("H").value = val2;
      r.getCell("H").font = { size: 10, color: { argb: "FF0F172A" } };

      const lines = calcWrappedLines(val1, 48);
      r.height = Math.max(20, lines * 15 + 6);

      for (let c = 1; c <= colWidths.length; c++) {
        const cell = r.getCell(c);
        cell.fill = subHeaderFill;
        cell.border = thinBorder;
      }
      rowIdx++;
    });

    rowIdx++; // Leerzeile

    // --- Positionstabelle Kopf ---
    const headers = [
      "Pos.",
      "Start",
      "Ende",
      "Pause (Min.)",
      "Dauer (Std.)",
      "Qualifikation",
      "Ausgeführte Tätigkeit",
      "Verbrauchtes Material",
      "Sonstiges / Bemerkung",
    ];
    if (showPrices) headers.push("Betrag (€ netto)");

    const headerRow = sheet.getRow(rowIdx);
    headerRow.height = 24;
    headers.forEach((hText, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = hText;
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cell.fill = navyFill;
      cell.border = thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: i === 0 || i === 1 || i === 2 || i === 3 || i === 4 ? "center" : i === 9 ? "right" : "left",
        wrapText: true,
      };
    });
    rowIdx++;

    // --- Positionszeilen ---
    if (totals.positions.length === 0) {
      const emptyRow = sheet.getRow(rowIdx);
      sheet.mergeCells(`A${rowIdx}:${lastColLetter}${rowIdx}`);
      emptyRow.getCell("A").value = "Keine Leistungspositionen erfasst.";
      emptyRow.getCell("A").alignment = { horizontal: "center", vertical: "middle" };
      emptyRow.height = 22;
      rowIdx++;
    } else {
      totals.positions.forEach((p, idx) => {
        const r = sheet.getRow(rowIdx);
        const rowValues = [
          p.index,
          p.start || "-",
          p.end || "-",
          p.pause,
          `${p.hhmm} (${p.decimalHours} h)`,
          p.qualification,
          p.task || "-",
          p.material || "-",
          p.notes || "-",
        ];
        if (showPrices) rowValues.push(Number(p.lineNet.toFixed(2)));

        // Zeilenhöhe dynamisch mit calcWrappedLines berechnen
        const linesTask = calcWrappedLines(p.task, colWidths[6]);
        const linesMat = calcWrappedLines(p.material, colWidths[7]);
        const linesNotes = calcWrappedLines(p.notes, colWidths[8]);
        const maxLines = Math.max(1, linesTask, linesMat, linesNotes);
        r.height = Math.max(22, maxLines * 15 + 6);

        rowValues.forEach((val, cIdx) => {
          const cell = r.getCell(cIdx + 1);
          cell.value = val;
          cell.font = { size: 10, color: { argb: "FF0F172A" } };
          cell.border = thinBorder;
          if (idx % 2 === 1) cell.fill = zebraFill;

          if (cIdx <= 4) {
            cell.alignment = { horizontal: "center", vertical: "top" };
          } else if (cIdx === 9) {
            cell.alignment = { horizontal: "right", vertical: "top" };
            cell.numFmt = '#,##0.00 "€"';
          } else {
            cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
          }
        });

        rowIdx++;
      });
    }

    // --- Summenzeile Arbeitszeit ---
    const sumRow = sheet.getRow(rowIdx);
    sumRow.height = 24;
    sheet.mergeCells(`A${rowIdx}:D${rowIdx}`);
    sumRow.getCell("A").value = `Gesamt-Arbeitszeit (${totals.positions.length} Positionen):`;
    sumRow.getCell("A").font = { bold: true, size: 10, color: { argb: "FF1E3A8A" } };
    sumRow.getCell("A").alignment = { horizontal: "right", vertical: "middle" };

    sumRow.getCell("E").value = `${totals.totalHHMM} (${totals.totalDecimal} h)`;
    sumRow.getCell("E").font = { bold: true, size: 10, color: { argb: "FF1E3A8A" } };
    sumRow.getCell("E").alignment = { horizontal: "center", vertical: "middle" };

    if (showPrices) {
      sheet.mergeCells(`F${rowIdx}:I${rowIdx}`);
      sumRow.getCell("F").value = "Arbeitslohn Netto:";
      sumRow.getCell("F").font = { bold: true, size: 10 };
      sumRow.getCell("F").alignment = { horizontal: "right", vertical: "middle" };

      sumRow.getCell("J").value = Number(totals.laborNet.toFixed(2));
      sumRow.getCell("J").font = { bold: true, size: 10 };
      sumRow.getCell("J").numFmt = '#,##0.00 "€"';
      sumRow.getCell("J").alignment = { horizontal: "right", vertical: "middle" };
    } else {
      sheet.mergeCells(`F${rowIdx}:I${rowIdx}`);
    }

    for (let c = 1; c <= colWidths.length; c++) {
      sumRow.getCell(c).fill = totalFill;
      sumRow.getCell(c).border = thinBorder;
    }
    rowIdx++;

    // --- Optionale Preiskalkulation ---
    if (showPrices) {
      const priceRows = [
        ["Anfahrt (€ netto):", Number(report.travelCost || 0)],
        ["Materialpauschale / -kosten (€ netto):", Number(report.materialCost || 0)],
        ["Zwischensumme Netto:", Number(totals.totalNet.toFixed(2))],
        [`zzgl. ${totals.vatRate} % MwSt.:`, Number(totals.vatAmount.toFixed(2))],
        ["GESAMTBETRAG (inkl. MwSt.):", Number(totals.totalGross.toFixed(2))],
      ];

      priceRows.forEach(([label, amount], pIdx) => {
        const r = sheet.getRow(rowIdx);
        const isLast = pIdx === priceRows.length - 1;
        r.height = isLast ? 24 : 20;
        sheet.mergeCells(`A${rowIdx}:I${rowIdx}`);
        r.getCell("A").value = label;
        r.getCell("A").font = { bold: isLast || pIdx === 2, size: isLast ? 11 : 10 };
        r.getCell("A").alignment = { horizontal: "right", vertical: "middle" };

        r.getCell("J").value = Number(amount.toFixed(2));
        r.getCell("J").font = { bold: isLast || pIdx === 2, size: isLast ? 11 : 10 };
        r.getCell("J").numFmt = '#,##0.00 "€"';
        r.getCell("J").alignment = { horizontal: "right", vertical: "middle" };

        for (let c = 1; c <= colWidths.length; c++) {
          r.getCell(c).border = thinBorder;
          if (isLast) r.getCell(c).fill = totalFill;
        }
        rowIdx++;
      });
    }

    rowIdx += 1;

    // --- Unterschriften ---
    const sigHeaderRow = sheet.getRow(rowIdx);
    sigHeaderRow.height = 20;
    sheet.mergeCells(`A${rowIdx}:E${rowIdx}`);
    sheet.mergeCells(`F${rowIdx}:${lastColLetter}${rowIdx}`);
    sigHeaderRow.getCell("A").value = `Auftragnehmer (${report.company.name || "Firma"}): ${report.sigPlaceContractor || ""}`;
    sigHeaderRow.getCell("F").value = `Auftraggeber (Kunde): ${report.sigPlaceCustomer || ""}`;
    sigHeaderRow.getCell("A").font = { bold: true, size: 10 };
    sigHeaderRow.getCell("F").font = { bold: true, size: 10 };
    rowIdx++;

    const sigBoxRow = sheet.getRow(rowIdx);
    sigBoxRow.height = 68;
    sheet.mergeCells(`A${rowIdx}:E${rowIdx}`);
    sheet.mergeCells(`F${rowIdx}:${lastColLetter}${rowIdx}`);
    for (let c = 1; c <= colWidths.length; c++) {
      sigBoxRow.getCell(c).border = thinBorder;
    }

    if (report.sigContractorData) {
      const sig1 = await normalizeImageForOffice(report.sigContractorData, "png");
      if (sig1) {
        const id1 = workbook.addImage({ base64: sig1.base64, extension: "png" });
        sheet.addImage(id1, {
          tl: { col: 0.3, row: rowIdx - 0.9 },
          ext: { width: 180, height: 72 },
        });
      }
    }

    if (report.sigCustomerData) {
      const sig2 = await normalizeImageForOffice(report.sigCustomerData, "png");
      if (sig2) {
        const id2 = workbook.addImage({ base64: sig2.base64, extension: "png" });
        sheet.addImage(id2, {
          tl: { col: 5.3, row: rowIdx - 0.9 },
          ext: { width: 180, height: 72 },
        });
      }
    }

    // --- Zweites Tabellenblatt für Fotos (falls vorhanden) ---
    if (Array.isArray(report.photos) && report.photos.length > 0) {
      const photoSheet = workbook.addWorksheet("Foto-Dokumentation");
      photoSheet.columns = [{ width: 10 }, { width: 48 }, { width: 45 }];

      photoSheet.mergeCells("A1:C1");
      const pTitle = photoSheet.getCell("A1");
      pTitle.value = `FOTO-DOKUMENTATION  •  Beleg-Nr. ${report.docId} vom ${germanDate}`;
      pTitle.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
      pTitle.fill = navyFill;
      pTitle.alignment = { vertical: "middle", indent: 1 };
      photoSheet.getRow(1).height = 28;

      const pHead = photoSheet.getRow(3);
      pHead.height = 22;
      ["Nr.", "Aufnahme", "Beschreibung / Notiz"].forEach((h, i) => {
        const cell = pHead.getCell(i + 1);
        cell.value = h;
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = navyFill;
        cell.border = thinBorder;
        cell.alignment = { horizontal: i === 0 ? "center" : "left", vertical: "middle" };
      });

      let pRowIdx = 4;
      for (let i = 0; i < report.photos.length; i++) {
        const ph = report.photos[i];
        const src = ph.dataUrl || ph.src || ph.url || "";
        const normImg = await normalizeImageForOffice(src, "jpeg");
        const r = photoSheet.getRow(pRowIdx);
        r.height = 175;

        r.getCell(1).value = i + 1;
        r.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
        r.getCell(1).font = { bold: true, size: 11 };

        const captionText = [ph.caption || ph.title || `Foto ${i + 1}`, ph.timestamp || ""].filter(Boolean).join("\n");
        r.getCell(3).value = captionText;
        r.getCell(3).alignment = { horizontal: "left", vertical: "top", wrapText: true };

        for (let c = 1; c <= 3; c++) r.getCell(c).border = thinBorder;

        if (normImg) {
          const imgId = workbook.addImage({
            base64: normImg.base64,
            extension: "jpeg",
          });
          const aspect = normImg.width / Math.max(1, normImg.height);
          const targetH = 215;
          const targetW = Math.min(310, Math.round(targetH * aspect));
          photoSheet.addImage(imgId, {
            tl: { col: 1.1, row: pRowIdx - 0.92 },
            ext: { width: targetW, height: targetH },
          });
        } else {
          r.getCell(2).value = "(Bild konnte nicht eingebettet werden)";
          r.getCell(2).alignment = { horizontal: "center", vertical: "middle" };
        }

        pRowIdx++;
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const safeCust = sanitizeFilename(report.kunde || "Kunde");
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}.xlsx`;

    return { buffer, filename };
  }

  async function exportToExcel(reportOverride = null) {
    try {
      notify("Excel-Datei (.xlsx) wird erstellt...", "info");
      const { buffer, filename } = await createExcelBufferAndFilename(reportOverride);
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      triggerDownload(blob, filename);
      notify(`Excel-Datei "${filename}" erfolgreich heruntergeladen.`, "success");
    } catch (err) {
      console.error("Fehler beim Excel-Export:", err);
      notify(`Excel-Export fehlgeschlagen: ${err.message || err}`, "error");
    }
  }

  // ============================================================================
  // 4. WORD-EXPORT (.DOCX VIA DOCX.JS)
  // ============================================================================

  async function createWordBlobAndFilename(reportOverride = null) {
    if (typeof window.docx === "undefined") {
      throw new Error("Word-Bibliothek (docx.js) konnte nicht geladen werden.");
    }

    const {
      Document,
      Packer,
      Paragraph,
      TextRun,
      Table,
      TableRow,
      TableCell,
      WidthType,
      AlignmentType,
      BorderStyle,
      ImageRun,
      ShadingType,
    } = window.docx;

    const report = reportOverride || getActiveReportSnapshot();
    const totals = calculateTotals(report);
    const germanDate = formatGermanDate(report.datum);
    const timeMode = report.timeMode || "full";
    const showPrices = Boolean(report.showPrices);

    const cellBorders = {
      top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
    };

    const children = [];

    // Briefkopf
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: report.company.name || "Schreinerei Edwin Felten", bold: true, size: 28, color: "1E3A8A" }),
        ],
        spacing: { after: 60 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: `${report.company.street || ""} • ${report.company.city || ""} • Tel.: ${report.company.phone || ""} • ${report.company.email || ""}`,
            size: 18,
            color: "475569",
          }),
        ],
        spacing: { after: 200 },
      }),
      new Paragraph({
        children: [
          new TextRun({ text: `LEISTUNGSNACHWEIS Nr. ${report.docId}`, bold: true, size: 26 }),
          new TextRun({ text: `   (Datum: ${germanDate})`, size: 22, color: "334155" }),
        ],
        spacing: { after: 180 },
      })
    );

    // Auftragsinfos
    const infoLines = [
      ["Kunde / Auftraggeber: ", report.kunde || "-"],
      ["Projekt / Bauvorhaben: ", report.projekt || "-"],
      ["Einsatzort / Adresse: ", report.adresse || "-"],
    ];

    infoLines.forEach(([lbl, val]) => {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: lbl, bold: true, size: 20, color: "334155" }),
            new TextRun({ text: val, size: 20 }),
          ],
          spacing: { after: 60 },
        })
      );
    });

    children.push(new Paragraph({ text: "", spacing: { after: 120 } }));

    // Positionstabelle aufbauen
    const headerLabels = ["Pos."];
    if (timeMode === "full") {
      headerLabels.push("Start", "Ende", "Pause", "Dauer");
    } else if (timeMode === "duration_only") {
      headerLabels.push("Dauer");
    }
    headerLabels.push("Qualifikation", "Tätigkeit", "Material", "Sonstiges");
    if (showPrices) headerLabels.push("Netto");

    const tableRows = [
      new TableRow({
        tableHeader: true,
        children: headerLabels.map(
          (text) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: "1E3A8A" },
              borders: cellBorders,
              children: [
                new Paragraph({
                  children: [new TextRun({ text, bold: true, size: 18, color: "FFFFFF" })],
                }),
              ],
            })
        ),
      }),
    ];

    totals.positions.forEach((p) => {
      const cellsText = [String(p.index)];
      if (timeMode === "full") {
        cellsText.push(p.start || "-", p.end || "-", `${p.pause}m`, `${p.hhmm} (${p.decimalHours}h)`);
      } else if (timeMode === "duration_only") {
        cellsText.push(`${p.hhmm} (${p.decimalHours}h)`);
      }
      cellsText.push(p.qualification, p.task || "-", p.material || "-", p.notes || "-");
      if (showPrices) cellsText.push(formatCurrency(p.lineNet));

      tableRows.push(
        new TableRow({
          children: cellsText.map(
            (txt) =>
              new TableCell({
                borders: cellBorders,
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: String(txt), size: 18 })],
                  }),
                ],
              })
          ),
        })
      );
    });

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tableRows,
      })
    );

    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `Gesamt-Arbeitszeit: ${totals.totalHHMM} Std. (${totals.totalDecimal} h)`,
            bold: true,
            size: 22,
          }),
        ],
        spacing: { before: 180, after: 100 },
      })
    );

    if (showPrices) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `Arbeitslohn Netto: ${formatCurrency(totals.laborNet)}  |  Anfahrt & Material: ${formatCurrency(
                totals.extrasNet
              )}  |  Summe Netto: ${formatCurrency(totals.totalNet)}  |  Gesamt (inkl. ${totals.vatRate}% MwSt.): ${formatCurrency(
                totals.totalGross
              )}`,
              bold: true,
              size: 20,
              color: "065F46",
            }),
          ],
          spacing: { after: 180 },
        })
      );
    }

    // Unterschriften
    const sig1Img = report.sigContractorData ? await normalizeImageForOffice(report.sigContractorData, "png") : null;
    const sig2Img = report.sigCustomerData ? await normalizeImageForOffice(report.sigCustomerData, "png") : null;

    const buildSigCell = (title, place, imgObj) => {
      const cellChildren = [
        new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 18 })], spacing: { after: 60 } }),
      ];
      if (place) {
        cellChildren.push(new Paragraph({ children: [new TextRun({ text: place, size: 18, color: "475569" })] }));
      }
      if (imgObj) {
        const binary = atob(imgObj.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        cellChildren.push(
          new Paragraph({
            children: [
              new ImageRun({
                data: bytes,
                transformation: { width: 160, height: 65 },
              }),
            ],
          })
        );
      } else {
        cellChildren.push(new Paragraph({ text: "\n\n_____________________________" }));
      }
      return new TableCell({
        borders: cellBorders,
        width: { size: 50, type: WidthType.PERCENTAGE },
        children: cellChildren,
      });
    };

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              buildSigCell(`Auftragnehmer (${report.company.name || "Firma"})`, report.sigPlaceContractor, sig1Img),
              buildSigCell("Auftraggeber (Kunde)", report.sigPlaceCustomer, sig2Img),
            ],
          }),
        ],
      })
    );

    // Fotos anhängen
    if (Array.isArray(report.photos) && report.photos.length > 0) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: "Foto-Dokumentation", bold: true, size: 24, color: "1E3A8A" })],
          spacing: { before: 280, after: 140 },
        })
      );

      for (let i = 0; i < report.photos.length; i++) {
        const ph = report.photos[i];
        const norm = await normalizeImageForOffice(ph.dataUrl || ph.src || "", "jpeg");
        if (norm) {
          const binary = atob(norm.base64);
          const bytes = new Uint8Array(binary.length);
          for (let j = 0; j < binary.length; j++) bytes[j] = binary.charCodeAt(j);
          const aspect = norm.width / Math.max(1, norm.height);
          const w = 360;
          const h = Math.round(w / aspect);

          children.push(
            new Paragraph({
              children: [new ImageRun({ data: bytes, transformation: { width: w, height: h } })],
              spacing: { after: 60 },
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `Foto ${i + 1}: ${ph.caption || ph.title || "Baustellenaufnahme"}`,
                  italics: true,
                  size: 18,
                  color: "475569",
                }),
              ],
              spacing: { after: 180 },
            })
          );
        }
      }
    }

    const doc = new Document({
      sections: [{ children }],
    });

    const blob = await Packer.toBlob(doc);
    const safeCust = sanitizeFilename(report.kunde || "Kunde");
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}.docx`;
    return { blob, filename };
  }

  async function exportToWord(reportOverride = null) {
    try {
      notify("Word-Dokument (.docx) wird erstellt...", "info");
      const { blob, filename } = await createWordBlobAndFilename(reportOverride);
      triggerDownload(blob, filename);
      notify(`Word-Dokument "${filename}" erfolgreich heruntergeladen.`, "success");
    } catch (err) {
      console.error("Fehler beim Word-Export:", err);
      notify(`Word-Export fehlgeschlagen: ${err.message || err}`, "error");
    }
  }

  // ============================================================================
  // 5. DRUCKANSICHT & AUSGABE-CENTER (HUB)
  // ============================================================================

  function prepareAndPrint() {
    const report = getActiveReportSnapshot();
    const germanDate = formatGermanDate(report.datum);

    const setMirror = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val || "-";
    };

    setMirror("print-date-display", germanDate);
    setMirror("print-id-display", report.docId);
    setMirror("print-kunde-mirror", report.kunde);
    setMirror("print-projekt-mirror", report.projekt);
    setMirror("print-datum-mirror", germanDate);
    setMirror("print-adresse-mirror", report.adresse);
    setMirror("print-photo-doc-id", report.docId);
    setMirror("print-photo-doc-date", germanDate);
    setMirror("print-sig-place-contractor", report.sigPlaceContractor);
    setMirror("print-sig-place-customer", report.sigPlaceCustomer);

    const syncSigPrintImg = (imgId, dataUrl) => {
      const img = document.getElementById(imgId);
      if (!img) return;
      if (dataUrl) {
        img.src = dataUrl;
        img.classList.remove("hidden");
      } else {
        img.classList.add("hidden");
      }
    };

    syncSigPrintImg("print-sig-img-contractor", report.sigContractorData);
    syncSigPrintImg("print-sig-img-customer", report.sigCustomerData);

    window.print();
  }

  function buildShareSummaryText(report) {
    const totals = calculateTotals(report);
    const lines = [
      `Leistungsnachweis ${report.docId} vom ${formatGermanDate(report.datum)}`,
      `Firma: ${report.company.name || "Schreinerei Edwin Felten"}`,
      report.kunde ? `Kunde: ${report.kunde}` : null,
      report.projekt ? `Projekt: ${report.projekt}` : null,
      report.adresse ? `Einsatzort: ${report.adresse}` : null,
      "",
      "Leistungen:",
      ...totals.positions.map(
        (p) =>
          `${p.index}. ${p.task || "Arbeit"} (${p.hhmm} Std. / ${p.qualification})${
            p.material ? ` – Material: ${p.material}` : ""
          }`
      ),
      "",
      `Gesamt-Arbeitszeit: ${totals.totalHHMM} Std. (${totals.totalDecimal} h)`,
    ].filter((l) => l !== null);

    if (report.showPrices) {
      lines.push(`Gesamtbetrag (inkl. ${totals.vatRate}% MwSt.): ${formatCurrency(totals.totalGross)}`);
    }

    return lines.join("\n");
  }

  function openOutputHub(openPreview = false) {
    const modal = document.getElementById("output-hub-modal");
    if (!modal) return;

    const report = getActiveReportSnapshot();
    const totals = calculateTotals(report);

    const badge = document.getElementById("hub-doc-badge");
    if (badge) badge.textContent = report.docId;

    const sub = document.getElementById("hub-doc-subtitle");
    if (sub) sub.textContent = `${report.kunde || "Ohne Kundennamen"} • ${formatGermanDate(report.datum)}`;

    const sumEl = document.getElementById("hub-total-summary");
    if (sumEl) sumEl.textContent = `${totals.totalHHMM} Std. (${totals.totalDecimal} h)`;

    const hubPriceToggle = document.getElementById("hub-toggle-prices");
    const mainPriceToggle = document.getElementById("toggle-show-prices");
    if (hubPriceToggle && mainPriceToggle) {
      hubPriceToggle.checked = mainPriceToggle.checked;
    }

    // Beleg-Checkliste befüllen
    const grid = document.getElementById("hub-checklist-grid");
    if (grid) {
      const checks = [
        { label: "Kunde", ok: Boolean(report.kunde) },
        { label: `${totals.positions.length} Pos.`, ok: totals.positions.length > 0 },
        {
          label: `Unterschr. (${(report.sigContractorData ? 1 : 0) + (report.sigCustomerData ? 1 : 0)}/2)`,
          ok: Boolean(report.sigContractorData && report.sigCustomerData),
        },
        { label: `${report.photos.length} Fotos`, ok: report.photos.length > 0 },
      ];
      grid.innerHTML = checks
        .map(
          (c) => `
          <div class="px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${
            c.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-amber-50 border-amber-200 text-amber-800"
          }">
            <span class="w-2 h-2 rounded-full ${c.ok ? "bg-emerald-500" : "bg-amber-500"}"></span>
            <span class="font-semibold truncate">${c.label}</span>
          </div>`
        )
        .join("");
    }

    const previewTextarea = document.getElementById("share-preview-text");
    if (previewTextarea) {
      previewTextarea.value = buildShareSummaryText(report);
    }

    const previewBox = document.getElementById("hub-share-preview-box");
    if (previewBox && openPreview) {
      previewBox.classList.remove("hidden");
    }

    const attBox = document.getElementById("share-attachments-box");
    const attLbl = document.getElementById("share-attachments-label");
    if (attBox) {
      if (report.photos.length > 0) {
        attBox.classList.remove("hidden");
        if (attLbl) attLbl.textContent = `${report.photos.length} Foto(s) als Anhang verfügbar:`;
      } else {
        attBox.classList.add("hidden");
      }
    }

    updateHubTimeModeButtons();
    modal.classList.remove("hidden");
    modal.classList.add("flex");
  }

  function closeOutputHub() {
    const modal = document.getElementById("output-hub-modal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  function updateHubTimeModeButtons() {
    const mode = window.currentOutputTimeMode || "full";
    document.querySelectorAll(".hub-time-btn").forEach((btn) => {
      const isSelected = btn.getAttribute("data-hub-time-mode") === mode;
      btn.classList.toggle("border-brand-600", isSelected);
      btn.classList.toggle("bg-brand-50", isSelected);
      btn.classList.toggle("text-brand-900", isSelected);
      btn.classList.toggle("border-slate-200", !isSelected);
      btn.classList.toggle("bg-white", !isSelected);
      btn.classList.toggle("text-slate-700", !isSelected);
    });
  }

  // ============================================================================
  // 6. EVENT-BINDUNG & GLOBALE EXPORTS
  // ============================================================================

  function bindExportEvents() {
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", fn);
    };

    // Desktop & Hub Exporte
    on("btn-export-excel", () => exportToExcel());
    on("hub-btn-excel", () => exportToExcel());

    on("btn-export-word", () => exportToWord());
    on("hub-btn-word", () => exportToWord());

    on("btn-print", () => prepareAndPrint());
    on("hub-btn-print", () => {
      closeOutputHub();
      setTimeout(prepareAndPrint, 120);
    });

    // Ausgabe-Hub öffnen / schließen
    on("btn-desktop-open-output-hub", () => openOutputHub(false));
    on("btn-mobile-output-hub", () => openOutputHub(false));
    on("btn-share-report", () => openOutputHub(true));
    on("close-output-hub-btn", closeOutputHub);
    on("cancel-output-hub-btn", closeOutputHub);

    // Zeitmodus im Ausgabe-Hub umschalten
    document.querySelectorAll(".hub-time-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.currentOutputTimeMode = btn.getAttribute("data-hub-time-mode") || "full";
        updateHubTimeModeButtons();
      });
    });

    // Preis-Toggle synchronisieren
    const hubPrice = document.getElementById("hub-toggle-prices");
    const mainPrice = document.getElementById("toggle-show-prices");
    if (hubPrice && mainPrice) {
      hubPrice.addEventListener("change", () => {
        mainPrice.checked = hubPrice.checked;
        mainPrice.dispatchEvent(new Event("change"));
        const previewTextarea = document.getElementById("share-preview-text");
        if (previewTextarea) previewTextarea.value = buildShareSummaryText(getActiveReportSnapshot());
      });
    }

    on("hub-toggle-preview-btn", () => {
      document.getElementById("hub-share-preview-box")?.classList.toggle("hidden");
    });

    // Teilen-Aktionen (Text kopieren, WhatsApp, E-Mail, Natives Teilen, Fotos laden)
    on("btn-share-copy", async () => {
      const text = buildShareSummaryText(getActiveReportSnapshot());
      try {
        await navigator.clipboard.writeText(text);
        notify("Zusammenfassung in die Zwischenablage kopiert.", "success");
      } catch {
        notify("Kopieren nicht möglich.", "error");
      }
    });

    on("btn-share-whatsapp", () => {
      const text = encodeURIComponent(buildShareSummaryText(getActiveReportSnapshot()));
      window.open(`https://wa.me/?text=${text}`, "_blank", "noopener,noreferrer");
    });

    on("btn-share-mail", () => {
      const report = getActiveReportSnapshot();
      const subject = encodeURIComponent(`Leistungsnachweis ${report.docId} – ${report.kunde || "Kunde"}`);
      const body = encodeURIComponent(buildShareSummaryText(report));
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
    });

    on("hub-btn-native-share", async () => {
      const report = getActiveReportSnapshot();
      const text = buildShareSummaryText(report);
      if (navigator.share) {
        try {
          await navigator.share({
            title: `Leistungsnachweis ${report.docId}`,
            text,
          });
        } catch (err) {
          if (err?.name !== "AbortError") notify("Teilen abgebrochen.", "info");
        }
      } else {
        notify("Direktes Teilen wird von diesem Browser nicht unterstützt – bitte Text kopieren oder E-Mail nutzen.", "info");
      }
    });

    on("btn-share-download-photos", async () => {
      const report = getActiveReportSnapshot();
      if (!report.photos.length) return;
      for (let i = 0; i < report.photos.length; i++) {
        const norm = await normalizeImageForOffice(report.photos[i].dataUrl || report.photos[i].src || "", "jpeg");
        if (norm) {
          const res = await fetch(norm.dataUrl);
          const blob = await res.blob();
          triggerDownload(blob, `${sanitizeFilename(report.docId)}_Foto_${i + 1}.jpg`);
        }
      }
      notify(`${report.photos.length} Foto(s) heruntergeladen.`, "success");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindExportEvents);
  } else {
    bindExportEvents();
  }

  // Globale API bereitstellen (für app.js, ui.js, mobile-Menü etc.)
  window.calcWrappedLines = calcWrappedLines;
  window.createExcelBufferAndFilename = createExcelBufferAndFilename;
  window.exportToExcel = exportToExcel;
  window.createWordBlobAndFilename = createWordBlobAndFilename;
  window.exportToWord = exportToWord;
  window.prepareAndPrint = prepareAndPrint;
  window.openOutputHub = openOutputHub;
  window.closeOutputHub = closeOutputHub;
})();
