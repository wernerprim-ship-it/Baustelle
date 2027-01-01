/**
 * js/export.js
 * Komplettes Export-, Druck- & Versand-Modul für Leistungsnachweis 13-12-26 Cloud
 */
(function () {
  'use strict';

  // Neues Standard-Logo (Base64) – hier den kopierten String aus der Zwischenablage einfügen:
  const DEFAULT_LOGO_DATA_URL =
  'data:image/jpeg;base64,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';

  function calcWrappedLines(text, colWidth = 30) {
    if (text === null || text === undefined) return 1;
    const str = String(text).trim();
    if (!str) return 1;
    const effectiveWidth = Math.max(8, colWidth - 3);
    const paragraphs = str.split(/\r?\n/);
    let totalLines = 0;
    for (const para of paragraphs) {
      totalLines += para.length === 0 ? 1 : Math.ceil(para.length / effectiveWidth);
    }
    return Math.max(1, totalLines);
  }

  function sanitizeFilename(name) {
    return String(name || 'Beleg')
      .replace(/[\/\\:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .substring(0, 60);
  }

  function formatDecimalHours(minutes) {
    const hrs = (Number(minutes) || 0) / 60;
    return hrs.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatHHMM(minutes) {
    const total = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function getDefaultLogoDataUrl() {
    if (
      DEFAULT_LOGO_DATA_URL &&
      !DEFAULT_LOGO_DATA_URL.includes('HIER_DEN_KOPIERTEN_STRING_EINFUEGEN')
    ) {
      return DEFAULT_LOGO_DATA_URL;
    }
    if (typeof DEFAULT_CARPENTRY_SVG === 'undefined') return '';
    const svgClean = DEFAULT_CARPENTRY_SVG.trim().replace('<svg ', '<svg width="128" height="128" ');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgClean);
  }

  async function normalizeImageForOffice(dataUrl, preferredType = 'png') {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return null;
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 400;
          const h = img.naturalHeight || img.height || 300;
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');

          if (preferredType === 'jpeg') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetW, targetH);
          }

          ctx.drawImage(img, 0, 0, targetW, targetH);
          const mime = preferredType === 'jpeg' ? 'image/jpeg' : 'image/png';
          const outDataUrl = canvas.toDataURL(mime, 0.88);
          const base64 = outDataUrl.split(',')[1];
          resolve({
            base64,
            dataUrl: outDataUrl,
            extension: preferredType === 'jpeg' ? 'jpeg' : 'png',
            width: targetW,
            height: targetH,
          });
        } catch (err) {
          console.warn('Bildkonvertierung fehlgeschlagen:', err);
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function getActiveReportSnapshot() {
    const rep = currentReport || {};
    const company = masterData?.company || DEFAULT_COMPANY_DATA;
    const billingTotals = getReportBillingTotals(rep);

    const enrichedPositions = (rep.positionen || []).map((pos, idx) => {
      const qKey = pos.qualifikation || 'geselle';
      const qMeta = getQualificationMeta(qKey);
      const isFlat = qKey === 'pauschale';
      const mins = isFlat ? 0 : (calculateNetMinutes(pos) || 0);
      const rate = getQualificationRate(qKey, rep);
      const lineNet = isFlat ? rate : roundCurrency((mins / 60) * rate);

      return {
        index: idx + 1,
        start: pos.startzeit || '',
        end: pos.endezeit || '',
        pause: parseInt(pos.pause, 10) || 0,
        minutes: mins,
        hhmm: isFlat ? 'Pauschale' : formatHHMM(mins),
        decimalHours: isFlat ? 'Festpreis' : formatDecimalHours(mins),
        isFlat,
        qualKey: qKey,
        qualification: qMeta.label,
        rate,
        lineNet,
        task: pos.taetigkeit || '',
        material: pos.material || '',
        notes: pos.sonstiges || '',
        lv: (pos.lv === 'N') ? 'N' : 'J',
      };
    });

    return {
      docId: rep.id || '2026-001',
      kunde: rep.kunde || '',
      projekt: rep.projekt || '',
      datum: rep.datum || getTodayISO(),
      adresse: rep.adresse || '',
      round15: Boolean(uiPrefs?.roundTo15),
      showPrices: Boolean(uiPrefs?.showPrices),
      wordOnlyLv: Boolean(uiPrefs?.wordOnlyLv),
      timeMode: uiPrefs?.wordTimeMode || 'full',
      company,
      positions: enrichedPositions,
      photos: Array.isArray(rep.fotos) ? rep.fotos : [],
      sigContractorData: rep.signatures?.contractor || '',
      sigCustomerData: rep.signatures?.customer || '',
      sigPlaceContractor: rep.signatures?.contractorPlaceDate || '',
      sigPlaceCustomer: rep.signatures?.customerPlaceDate || '',
      travelCost: billingTotals.travelCost,
      materialCost: billingTotals.materialCost,
      totals: billingTotals,
    };
  }

  // ============================================================================
  // EXCEL-EXPORT (.XLSX)
  // ============================================================================

  async function createExcelBufferAndFilename() {
    if (typeof window.ExcelJS === 'undefined') {
      throw new Error('ExcelJS-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen.');
    }

    const report = getActiveReportSnapshot();
    const onlyLv = Boolean(document.getElementById('hub-filter-lv-only')?.checked ?? report.wordOnlyLv);

    if (onlyLv) {
      const filteredRaw = (currentReport.positionen || []).filter((p) => (p.lv === 'N' ? 'N' : 'J') === 'J');
      if (filteredRaw.length === 0) {
        throw new Error('Keine Positionen mit LV = J für die Word-Ausgabe vorhanden.');
      }
      report.positions = report.positions.filter((p) => p.lv === 'J');
      report.totals = getReportBillingTotals({ ...currentReport, positionen: filteredRaw });
    }

    const totals = report.totals;
    const germanDate = formatDateGerman(report.datum);

    const workbook = new window.ExcelJS.Workbook();
    workbook.creator = report.company?.name || 'Leistungsnachweis App';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Leistungsnachweis', {
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const showPrices = report.showPrices;
    const colWidths = showPrices
      ? [7, 11, 11, 11, 15, 16, 36, 28, 22, 15]
      : [7, 11, 11, 11, 15, 16, 38, 30, 24];

    sheet.columns = colWidths.map((w) => ({ width: w }));
    const lastColLetter = showPrices ? 'J' : 'I';

    const navyFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    const subHeaderFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    const zebraFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    const totalFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    const thinBorder = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };

    sheet.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = sheet.getCell('A1');
    titleCell.value = `LEISTUNGSNACHWEIS • Beleg-Nr. ${report.docId}`;
    titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = navyFill;
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(1).height = 30;

    sheet.mergeCells('A2:F2');
    sheet.getCell('A2').value = `${report.company.name || ''} | ${report.company.street || ''}, ${report.company.city || ''}`;
    sheet.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };

    sheet.mergeCells(`G2:${lastColLetter}2`);
    sheet.getCell('G2').value = `Datum: ${germanDate} | Tel.: ${report.company.phone || '-'}`;
    sheet.getCell('G2').font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
    sheet.getCell('G2').alignment = { horizontal: 'right' };
    sheet.getRow(2).height = 20;

    const logoSrc = report.company.logoDataUrl || getDefaultLogoDataUrl();
    if (logoSrc) {
      const logoImg = await normalizeImageForOffice(logoSrc, 'png');
      if (logoImg) {
        const logoId = workbook.addImage({ base64: logoImg.base64, extension: 'png' });
        sheet.addImage(logoId, {
          tl: { col: showPrices ? 9.1 : 8.1, row: 0.08 },
          ext: { width: 42, height: 42 },
        });
      }
    }

    let rowIdx = 4;
    const metaRows = [
      ['Kunde / Auftraggeber:', report.kunde || '-', 'Datum:', germanDate],
      ['Projekt / Bauvorhaben:', report.projekt || '-', 'Beleg-Nr.:', report.docId],
      ['Einsatzort / Adresse:', report.adresse || '-', 'Rundung:', report.round15 ? '15 Min. (0,25 h)' : 'Minutengenau'],
    ];

    metaRows.forEach(([lbl1, val1, lbl2, val2]) => {
      const r = sheet.getRow(rowIdx);
      sheet.mergeCells(`A${rowIdx}:B${rowIdx}`);
      sheet.mergeCells(`C${rowIdx}:F${rowIdx}`);
      sheet.mergeCells(`H${rowIdx}:${lastColLetter}${rowIdx}`);

      r.getCell('A').value = lbl1;
      r.getCell('A').font = { bold: true, size: 10, color: { argb: 'FF475569' } };
      r.getCell('C').value = val1;
      r.getCell('C').font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
      r.getCell('C').alignment = { wrapText: true, vertical: 'middle' };

      r.getCell('G').value = lbl2;
      r.getCell('G').font = { bold: true, size: 10, color: { argb: 'FF475569' } };
      r.getCell('H').value = val2;
      r.getCell('H').font = { size: 10, color: { argb: 'FF0F172A' } };

      const lines = calcWrappedLines(val1, 48);
      r.height = Math.max(20, lines * 15 + 6);

      for (let c = 1; c <= colWidths.length; c++) {
        const cell = r.getCell(c);
        cell.fill = subHeaderFill;
        cell.border = thinBorder;
      }
      rowIdx++;
    });

    rowIdx++;

    const headers = [
      'Pos.',
      'Start',
      'Ende',
      'Pause (Min.)',
      'Dauer (Std.)',
      'Qualifikation',
      'Ausgeführte Tätigkeit',
      'Verbrauchtes Material',
      'Sonstiges / Bemerkung',
    ];
    if (showPrices) headers.push('Betrag (€ netto)');

    const headerRow = sheet.getRow(rowIdx);
    headerRow.height = 24;
    headers.forEach((hText, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = hText;
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = navyFill;
      cell.border = thinBorder;
      cell.alignment = {
        vertical: 'middle',
        horizontal: i <= 4 ? 'center' : i === 9 ? 'right' : 'left',
        wrapText: true,
      };
    });
    rowIdx++;

    if (report.positions.length === 0) {
      const emptyRow = sheet.getRow(rowIdx);
      sheet.mergeCells(`A${rowIdx}:${lastColLetter}${rowIdx}`);
      emptyRow.getCell('A').value = 'Keine Leistungspositionen erfasst.';
      emptyRow.getCell('A').alignment = { horizontal: 'center', vertical: 'middle' };
      emptyRow.height = 22;
      rowIdx++;
    } else {
      report.positions.forEach((p, idx) => {
        const r = sheet.getRow(rowIdx);
        const durText = p.isFlat ? 'Pauschale' : `${p.hhmm} (${p.decimalHours} h)`;
        const rowValues = [
          p.index,
          p.start || '-',
          p.end || '-',
          p.pause,
          durText,
          p.qualification,
          p.task || '-',
          p.material || '-',
          p.notes || '-',
        ];
        if (showPrices) rowValues.push(Number(p.lineNet.toFixed(2)));

        const maxLines = Math.max(
          1,
          calcWrappedLines(p.task, colWidths[6]),
          calcWrappedLines(p.material, colWidths[7]),
          calcWrappedLines(p.notes, colWidths[8])
        );
        r.height = Math.max(22, maxLines * 15 + 6);

        rowValues.forEach((val, cIdx) => {
          const cell = r.getCell(cIdx + 1);
          cell.value = val;
          cell.font = { size: 10, color: { argb: 'FF0F172A' } };
          cell.border = thinBorder;
          if (idx % 2 === 1) cell.fill = zebraFill;

          if (cIdx <= 4) {
            cell.alignment = { horizontal: 'center', vertical: 'top' };
          } else if (cIdx === 9) {
            cell.alignment = { horizontal: 'right', vertical: 'top' };
            cell.numFmt = '#,##0.00 "€"';
          } else {
            cell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
          }
        });
        rowIdx++;
      });
    }

    const sumRow = sheet.getRow(rowIdx);
    sumRow.height = 24;
    sheet.mergeCells(`A${rowIdx}:D${rowIdx}`);
    sumRow.getCell('A').value = `Gesamt-Arbeitszeit (${report.positions.length} Positionen):`;
    sumRow.getCell('A').font = { bold: true, size: 10, color: { argb: 'FF1E3A8A' } };
    sumRow.getCell('A').alignment = { horizontal: 'right', vertical: 'middle' };

    sumRow.getCell('E').value = `${formatHHMM(totals.totalNetMinutes)} (${formatDecimalHours(totals.totalNetMinutes)} h)`;
    sumRow.getCell('E').font = { bold: true, size: 10, color: { argb: 'FF1E3A8A' } };
    sumRow.getCell('E').alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells(`F${rowIdx}:I${rowIdx}`);
    if (showPrices) {
      sumRow.getCell('F').value = 'Arbeitslohn Netto:';
      sumRow.getCell('F').font = { bold: true, size: 10 };
      sumRow.getCell('F').alignment = { horizontal: 'right', vertical: 'middle' };

      sumRow.getCell('J').value = Number(totals.laborNet.toFixed(2));
      sumRow.getCell('J').font = { bold: true, size: 10 };
      sumRow.getCell('J').numFmt = '#,##0.00 "€"';
      sumRow.getCell('J').alignment = { horizontal: 'right', vertical: 'middle' };
    }

    for (let c = 1; c <= colWidths.length; c++) {
      sumRow.getCell(c).fill = totalFill;
      sumRow.getCell(c).border = thinBorder;
    }
    rowIdx++;

    if (showPrices) {
      const priceRows = [
        ['Anfahrt (€ netto):', totals.travelCost],
        ['Materialpauschale / -kosten (€ netto):', totals.materialCost],
        ['Zwischensumme Netto:', totals.totalNet],
        [`zzgl. ${totals.vatRate} % MwSt.:`, totals.vatAmount],
        ['GESAMTBETRAG (inkl. MwSt.):', totals.totalGross],
      ];

      priceRows.forEach(([label, amount], pIdx) => {
        const r = sheet.getRow(rowIdx);
        const isLast = pIdx === priceRows.length - 1;
        r.height = isLast ? 24 : 20;
        sheet.mergeCells(`A${rowIdx}:I${rowIdx}`);
        r.getCell('A').value = label;
        r.getCell('A').font = { bold: isLast || pIdx === 2, size: isLast ? 11 : 10 };
        r.getCell('A').alignment = { horizontal: 'right', vertical: 'middle' };

        r.getCell('J').value = Number(amount.toFixed(2));
        r.getCell('J').font = { bold: isLast || pIdx === 2, size: isLast ? 11 : 10 };
        r.getCell('J').numFmt = '#,##0.00 "€"';
        r.getCell('J').alignment = { horizontal: 'right', vertical: 'middle' };

        for (let c = 1; c <= colWidths.length; c++) {
          r.getCell(c).border = thinBorder;
          if (isLast) r.getCell(c).fill = totalFill;
        }
        rowIdx++;
      });
    }

    rowIdx += 1;

    const sigHeaderRow = sheet.getRow(rowIdx);
    sigHeaderRow.height = 20;
    sheet.mergeCells(`A${rowIdx}:E${rowIdx}`);
    sheet.mergeCells(`F${rowIdx}:${lastColLetter}${rowIdx}`);
    sigHeaderRow.getCell('A').value = `Auftragnehmer (${report.company.name || 'Firma'}): ${report.sigPlaceContractor || ''}`;
    sigHeaderRow.getCell('F').value = `Auftraggeber (Kunde): ${report.sigPlaceCustomer || ''}`;
    sigHeaderRow.getCell('A').font = { bold: true, size: 10 };
    sigHeaderRow.getCell('F').font = { bold: true, size: 10 };
    rowIdx++;

    const sigBoxRow = sheet.getRow(rowIdx);
    sigBoxRow.height = 68;
    sheet.mergeCells(`A${rowIdx}:E${rowIdx}`);
    sheet.mergeCells(`F${rowIdx}:${lastColLetter}${rowIdx}`);
    for (let c = 1; c <= colWidths.length; c++) {
      sigBoxRow.getCell(c).border = thinBorder;
    }

    if (report.sigContractorData) {
      const sig1 = await normalizeImageForOffice(report.sigContractorData, 'png');
      if (sig1) {
        const id1 = workbook.addImage({ base64: sig1.base64, extension: 'png' });
        sheet.addImage(id1, { tl: { col: 0.3, row: rowIdx - 0.9 }, ext: { width: 180, height: 72 } });
      }
    }

    if (report.sigCustomerData) {
      const sig2 = await normalizeImageForOffice(report.sigCustomerData, 'png');
      if (sig2) {
        const id2 = workbook.addImage({ base64: sig2.base64, extension: 'png' });
        sheet.addImage(id2, { tl: { col: 5.3, row: rowIdx - 0.9 }, ext: { width: 180, height: 72 } });
      }
    }

    if (report.photos.length > 0) {
      const photoSheet = workbook.addWorksheet('Foto-Dokumentation');
      photoSheet.columns = [{ width: 10 }, { width: 48 }, { width: 45 }];

      photoSheet.mergeCells('A1:C1');
      const pTitle = photoSheet.getCell('A1');
      pTitle.value = `FOTO-DOKUMENTATION • Beleg-Nr. ${report.docId} vom ${germanDate}`;
      pTitle.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
      pTitle.fill = navyFill;
      pTitle.alignment = { vertical: 'middle', indent: 1 };
      photoSheet.getRow(1).height = 28;

      const pHead = photoSheet.getRow(3);
      pHead.height = 22;
      ['Nr.', 'Aufnahme', 'Beschreibung / Notiz'].forEach((h, i) => {
        const cell = pHead.getCell(i + 1);
        cell.value = h;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = navyFill;
        cell.border = thinBorder;
        cell.alignment = { horizontal: i === 0 ? 'center' : 'left', vertical: 'middle' };
      });

      let pRowIdx = 4;
      for (let i = 0; i < report.photos.length; i++) {
        const ph = report.photos[i];
        const normImg = await normalizeImageForOffice(ph.dataUrl || '', 'jpeg');
        const r = photoSheet.getRow(pRowIdx);
        r.height = 175;

        r.getCell(1).value = i + 1;
        r.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
        r.getCell(1).font = { bold: true, size: 11 };

        const tagStr = ph.tag ? `[${ph.tag}] ` : '';
        const metaStr = [ph.timestamp, ph.gpsText ? `GPS: ${ph.gpsText}` : ''].filter(Boolean).join(' • ');
        const captionText = [`${tagStr}${ph.caption || `Foto ${i + 1}`}`, metaStr].filter(Boolean).join('\n');
        r.getCell(3).value = captionText;
        r.getCell(3).alignment = { horizontal: 'left', vertical: 'top', wrapText: true };

        for (let c = 1; c <= 3; c++) r.getCell(c).border = thinBorder;

        if (normImg) {
          const imgId = workbook.addImage({ base64: normImg.base64, extension: 'jpeg' });
          const aspect = normImg.width / Math.max(1, normImg.height);
          const targetH = 215;
          const targetW = Math.min(310, Math.round(targetH * aspect));
          photoSheet.addImage(imgId, {
            tl: { col: 1.1, row: pRowIdx - 0.92 },
            ext: { width: targetW, height: targetH },
          });
        } else {
          r.getCell(2).value = '(Bild konnte nicht eingebettet werden)';
          r.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
        }
        pRowIdx++;
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const safeCust = sanitizeFilename(report.kunde || 'Kunde');
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}.xlsx`;
    return { buffer, filename };
  }

  async function exportToExcel() {
    try {
      showToast('Excel-Datei (.xlsx) wird erstellt...', 'info');
      const { buffer, filename } = await createExcelBufferAndFilename();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      triggerDownload(blob, filename);
      showToast(`Excel-Datei „${filename}“ heruntergeladen.`, 'success');
    } catch (err) {
      console.error('Fehler beim Excel-Export:', err);
      showToast(`Excel-Export fehlgeschlagen: ${err.message || err}`, 'error');
    }
  }

  // ============================================================================
  // WORD-EXPORT (.DOCX) - OPTIMIERTES LAYOUT (DXA, cantSplit, 2-Spalten-Fotos)
  // ============================================================================

  async function createWordBlobAndFilename(timeModeOverride = null) {
    if (typeof window.docx === 'undefined') {
      throw new Error('Word-Bibliothek (docx.js) konnte nicht geladen werden.');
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
      BorderStyle,
      ImageRun,
      ShadingType,
      AlignmentType,
      VerticalAlign,
      Footer,
      PageNumber,
    } = window.docx;

    const report = getActiveReportSnapshot();
    const onlyLv = Boolean(document.getElementById('hub-filter-lv-only')?.checked ?? report.wordOnlyLv);
    if (onlyLv) {
      const filteredRaw = (currentReport.positionen || []).filter((p) => (p.lv === 'N' ? 'N' : 'J') === 'J');
      if (filteredRaw.length === 0) {
        throw new Error('Keine Positionen mit LV = J für die Word-Ausgabe vorhanden.');
      }
      report.positions = report.positions.filter((p) => p.lv === 'J');
      report.totals = getReportBillingTotals({ ...currentReport, positionen: filteredRaw });
    }
    const totals = report.totals;
    const germanDate = formatDateGerman(report.datum);
    const timeMode = timeModeOverride || report.timeMode || 'full';
    const showPrices = report.showPrices;

    // DIN-A4-Seitenbreite: 11906 Twips (210 mm) abzgl. 2 × 720 Twips Rand = 10466 Twips
    const PAGE_MARGIN = 720;
    const CONTENT_W = 10466;
    const pctToDxa = (pct) => Math.round((CONTENT_W * pct) / 100);

    // Farbpalette
    const BRAND = '1E3A8A';      // Dunkelblau
    const BRAND_SOFT = 'EFF6FF'; // Hellblau
    const SLATE_DARK = '0F172A';
    const SLATE_TEXT = '334155';
    const SLATE_MUTED = '64748B';
    const ZEBRA = 'F8FAFC';
    const BORDER_CLR = 'CBD5E1';
    const GREEN_BG = 'ECFDF5';
    const GREEN_TXT = '065F46';

    const noBorders = {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    };

    const cellBorders = {
      top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_CLR },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_CLR },
      left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_CLR },
      right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_CLR },
    };

    const cellMargins = { top: 90, bottom: 90, left: 110, right: 110 };

    const children = [];

    // --------------------------------------------------------------------------
    // 1. BRIEFKOPF (Logo links, Firmendaten rechts)
    // --------------------------------------------------------------------------
    const logoSrc = report.company.logoDataUrl || getDefaultLogoDataUrl();
    const logoNorm = logoSrc ? await normalizeImageForOffice(logoSrc, 'png') : null;

    const leftHeaderChildren = [];
    if (logoNorm) {
      const bytes = dataUrlToUint8Array(logoNorm.dataUrl);
      const aspect = logoNorm.width / Math.max(1, logoNorm.height);
      const h = 48;
      const w = Math.min(130, Math.round(h * aspect));
      leftHeaderChildren.push(
        new Paragraph({
          children: [new ImageRun({ data: bytes, transformation: { width: w, height: h } })],
          spacing: { after: 60 },
        })
      );
    }
    leftHeaderChildren.push(
      new Paragraph({
        children: [
          new TextRun({
            text: report.company.name || 'Schreinerei Edwin Felten',
            bold: true,
            size: 28,
            color: BRAND,
            font: 'Calibri',
          }),
        ],
        spacing: { after: 20 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: [report.company.street, report.company.city].filter(Boolean).join(' • '),
            size: 18,
            color: SLATE_MUTED,
            font: 'Calibri',
          }),
        ],
      })
    );

    const contactLines = [
      report.company.phone ? `Tel.: ${report.company.phone}` : null,
      report.company.mobile ? `Mobil: ${report.company.mobile}` : null,
      report.company.email ? `E-Mail: ${report.company.email}` : null,
      report.company.extra ? report.company.extra : null,
    ].filter(Boolean);

    const rightHeaderChildren = contactLines.map(
      (line) =>
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          children: [new TextRun({ text: line, size: 17, color: SLATE_TEXT, font: 'Calibri' })],
          spacing: { after: 25 },
        })
    );

    const headerLeftW = pctToDxa(58);
    const headerRightW = CONTENT_W - headerLeftW;

    children.push(
      new Table({
        width: { size: CONTENT_W, type: WidthType.DXA },
        columnWidths: [headerLeftW, headerRightW],
        borders: noBorders,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: headerLeftW, type: WidthType.DXA },
                borders: {
                  ...noBorders,
                  bottom: { style: BorderStyle.SINGLE, size: 16, color: BRAND },
                },
                margins: { top: 0, bottom: 120, left: 0, right: 120 },
                verticalAlign: VerticalAlign.BOTTOM,
                children: leftHeaderChildren,
              }),
              new TableCell({
                width: { size: headerRightW, type: WidthType.DXA },
                borders: {
                  ...noBorders,
                  bottom: { style: BorderStyle.SINGLE, size: 16, color: BRAND },
                },
                margins: { top: 0, bottom: 120, left: 120, right: 0 },
                verticalAlign: VerticalAlign.BOTTOM,
                children: rightHeaderChildren.length
                  ? rightHeaderChildren
                  : [new Paragraph({ text: '' })],
              }),
            ],
          }),
        ],
      })
    );

    // --------------------------------------------------------------------------
    // 2. DOKUMENTTITEL
    // --------------------------------------------------------------------------
    const titleLeftW = pctToDxa(65);
    const titleRightW = CONTENT_W - titleLeftW;

    children.push(
      new Table({
        width: { size: CONTENT_W, type: WidthType.DXA },
        columnWidths: [titleLeftW, titleRightW],
        borders: noBorders,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: titleLeftW, type: WidthType.DXA },
                borders: noBorders,
                margins: { top: 200, bottom: 140, left: 0, right: 0 },
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: 'LEISTUNGSNACHWEIS',
                        bold: true,
                        size: 32,
                        color: SLATE_DARK,
                        font: 'Calibri',
                      }),
                    ],
                    spacing: { after: 30 },
                  }),
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: 'Nachweis über ausgeführte Arbeiten, Arbeitszeiten und Materialverbrauch',
                        size: 18,
                        color: SLATE_MUTED,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: titleRightW, type: WidthType.DXA },
                borders: noBorders,
                margins: { top: 200, bottom: 140, left: 0, right: 0 },
                verticalAlign: VerticalAlign.CENTER,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({ text: 'Beleg-Nr.: ', size: 19, color: SLATE_MUTED, font: 'Calibri' }),
                      new TextRun({ text: report.docId, bold: true, size: 22, color: BRAND, font: 'Calibri' }),
                    ],
                    spacing: { after: 30 },
                  }),
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({ text: 'Datum: ', size: 19, color: SLATE_MUTED, font: 'Calibri' }),
                      new TextRun({ text: germanDate, bold: true, size: 20, color: SLATE_DARK, font: 'Calibri' }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );

    // --------------------------------------------------------------------------
    // 3. AUFTRAGSDATEN-KARTE (2-Spalten-Raster)
    // --------------------------------------------------------------------------
    const metaLeftW = pctToDxa(26);
    const metaRightW = CONTENT_W - metaLeftW;

    const buildMetaRow = (label, value) =>
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: metaLeftW, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: ZEBRA },
            borders: cellBorders,
            margins: { top: 75, bottom: 75, left: 120, right: 100 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 18, color: SLATE_TEXT, font: 'Calibri' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: metaRightW, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: cellBorders,
            margins: { top: 75, bottom: 75, left: 120, right: 120 },
            children: [
              new Paragraph({
                children: [new TextRun({ text: value || '-', size: 19, color: SLATE_DARK, font: 'Calibri' })],
              }),
            ],
          }),
        ],
      });

    children.push(
      new Table({
        width: { size: CONTENT_W, type: WidthType.DXA },
        columnWidths: [metaLeftW, metaRightW],
        rows: [
          buildMetaRow('Kunde / Auftraggeber', report.kunde),
          buildMetaRow('Projekt / Bauvorhaben', report.projekt),
          buildMetaRow('Einsatzort / Adresse', report.adresse),
        ],
      }),
      new Paragraph({ text: '', spacing: { after: 180 } })
    );

    // --------------------------------------------------------------------------
    // 4. POSITIONSTABELLE (OHNE "POS.", "QUALIFIKATION", "MATERIAL", "SONSTIGES")
    // --------------------------------------------------------------------------
    const columns = [];

    if (timeMode === 'full') {
      columns.push(
        { key: 'start', label: 'Start', align: AlignmentType.CENTER, w: 9 },
        { key: 'end', label: 'Ende', align: AlignmentType.CENTER, w: 9 },
        { key: 'pause', label: 'Pause', align: AlignmentType.CENTER, w: 8 },
        { key: 'dur', label: 'Dauer', align: AlignmentType.CENTER, w: 14 }
      );
    } else if (timeMode === 'duration_only') {
      columns.push({ key: 'dur', label: 'Dauer', align: AlignmentType.CENTER, w: 16 });
    }

    columns.push(
      { key: 'task', label: 'Ausgeführte Tätigkeit', align: AlignmentType.LEFT, w: 0 }
    );

    if (showPrices) {
      columns.push({ key: 'net', label: 'Netto', align: AlignmentType.RIGHT, w: 11 });
    }

    // Restbreite automatisch an "Ausgeführte Tätigkeit" vergeben und in DXA umrechnen
    const usedW = columns.reduce((sum, c) => sum + c.w, 0);
    const taskCol = columns.find((c) => c.key === 'task');
    if (taskCol) taskCol.w = Math.max(20, 100 - usedW);

    let assignedDxa = 0;
    const colWidthsDxa = columns.map((col, idx) => {
      if (idx === columns.length - 1) return CONTENT_W - assignedDxa;
      const dxa = pctToDxa(col.w);
      assignedDxa += dxa;
      return dxa;
    });

    const tableRows = [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: columns.map(
          (col, cIdx) =>
            new TableCell({
              width: { size: colWidthsDxa[cIdx], type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, fill: BRAND },
              borders: cellBorders,
              margins: cellMargins,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: col.align,
                  children: [
                    new TextRun({
                      text: col.label,
                      bold: true,
                      size: 18,
                      color: 'FFFFFF',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
    ];

    if (report.positions.length === 0) {
      tableRows.push(
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              columnSpan: columns.length,
              width: { size: CONTENT_W, type: WidthType.DXA },
              borders: cellBorders,
              margins: { top: 140, bottom: 140, left: 120, right: 120 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: 'Keine Leistungspositionen erfasst.',
                      italics: true,
                      size: 18,
                      color: SLATE_MUTED,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    } else {
      report.positions.forEach((p, idx) => {
        const bg = idx % 2 === 1 ? ZEBRA : 'FFFFFF';
        const durStr = p.isFlat ? 'Pauschale' : `${p.hhmm}\n(${p.decimalHours} h)`;

        const valueMap = {
          pos: String(p.index),
          start: p.start || '-',
          end: p.end || '-',
          pause: `${p.pause} m`,
          dur: durStr,
          qual: p.qualification,
          task: p.task || '-',
          mat: p.material || '-',
          net: formatEuro(p.lineNet),
        };

        tableRows.push(
          new TableRow({
            cantSplit: true,
            children: columns.map((col, cIdx) => {
              const rawVal = String(valueMap[col.key] ?? '-');
              const lines = rawVal.split(/\r?\n/);
              const cellParas = lines.map(
                (ln) =>
                  new Paragraph({
                    alignment: col.align,
                    children: [
                      new TextRun({
                        text: ln,
                        bold: col.key === 'pos' || col.key === 'net',
                        size: 18,
                        color: SLATE_DARK,
                        font: 'Calibri',
                      }),
                    ],
                    spacing: { after: 20 },
                  })
              );

              // Falls unter "Sonstiges" eine Notiz steht, platzsparend unter der Tätigkeit einblenden
              if (col.key === 'task' && p.notes && String(p.notes).trim()) {
                cellParas.push(
                  new Paragraph({
                    alignment: col.align,
                    children: [
                      new TextRun({
                        text: `Hinweis: ${String(p.notes).trim()}`,
                        italics: true,
                        size: 16,
                        color: SLATE_MUTED,
                        font: 'Calibri',
                      }),
                    ],
                    spacing: { before: 20, after: 10 },
                  })
                );
              }

              return new TableCell({
                width: { size: colWidthsDxa[cIdx], type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: bg },
                borders: cellBorders,
                margins: cellMargins,
                verticalAlign: VerticalAlign.TOP,
                children: cellParas,
              });
            }),
          })
        );
      });
    }

    children.push(
      new Table({
        width: { size: CONTENT_W, type: WidthType.DXA },
        columnWidths: colWidthsDxa,
        rows: tableRows,
      })
    );

    // --------------------------------------------------------------------------
    // 5. SUMMEN- & ABRECHNUNGSBLOCK
    // --------------------------------------------------------------------------
    const sumLeftW = pctToDxa(65);
    const sumRightW = CONTENT_W - sumLeftW;

    const summaryRows = [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: sumLeftW, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: BRAND_SOFT },
            borders: cellBorders,
            margins: { top: 90, bottom: 90, left: 120, right: 120 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Gesamt-Arbeitszeit (${report.positions.length} Positionen)`,
                    bold: true,
                    size: 19,
                    color: BRAND,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: sumRightW, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: BRAND_SOFT },
            borders: cellBorders,
            margins: { top: 90, bottom: 90, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${formatHHMM(totals.totalNetMinutes)} Std.  (${formatDecimalHours(totals.totalNetMinutes)} h)`,
                    bold: true,
                    size: 20,
                    color: BRAND,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ];

    // Aufschlüsselung der Arbeitszeiten (und ggf. Pauschalen) nach Qualifikation
    const byQual = totals.byQualification || {};
    const qualOrder = [
      { key: 'meister', label: 'Meister' },
      { key: 'geselle', label: 'Geselle' },
      { key: 'azubi', label: 'Auszubildender' },
      { key: 'azubi1', label: 'Azubi 1.LJ' },
      { key: 'azubi2', label: 'Azubi 2.LJ' },
      { key: 'azubi3', label: 'Azubi 3.LJ' },
      { key: 'pauschale', label: 'Pauschale' },
    ];

    qualOrder.forEach(({ key, label }) => {
      const entry = byQual[key];
      if (!entry) return;
      const isFlat = Boolean(entry.isFlat || key === 'pauschale');
      if (isFlat ? entry.count <= 0 : entry.minutes <= 0) return;

      const rightText = isFlat
        ? `${entry.count}× Pauschale${showPrices ? ` (${formatEuro(entry.laborNet)})` : ''}`
        : `${formatHHMM(entry.minutes)} Std.  (${formatDecimalHours(entry.minutes)} h)${showPrices ? `  —  ${formatEuro(entry.laborNet)}` : ''}`;

      summaryRows.push(
        new TableRow({
          children: [
            new TableCell({
              width: { size: sumLeftW, type: WidthType.DXA },
              borders: cellBorders,
              margins: { top: 60, bottom: 60, left: 200, right: 120 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `davon ${label} (${entry.count} Pos.)`,
                      size: 17,
                      color: SLATE_MUTED,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: sumRightW, type: WidthType.DXA },
              borders: cellBorders,
              margins: { top: 60, bottom: 60, left: 120, right: 120 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: rightText,
                      size: 17,
                      color: SLATE_MUTED,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    });

    if (showPrices) {
      const addPriceRow = (lbl, val, isTotal = false) => {
        summaryRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: sumLeftW, type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: isTotal ? GREEN_BG : 'FFFFFF' },
                borders: cellBorders,
                margins: { top: 70, bottom: 70, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: lbl,
                        bold: isTotal,
                        size: isTotal ? 20 : 18,
                        color: isTotal ? GREEN_TXT : SLATE_TEXT,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: sumRightW, type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill: isTotal ? GREEN_BG : 'FFFFFF' },
                borders: cellBorders,
                margins: { top: 70, bottom: 70, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({
                        text: formatEuro(val),
                        bold: isTotal,
                        size: isTotal ? 21 : 18,
                        color: isTotal ? GREEN_TXT : SLATE_DARK,
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          })
        );
      };

      addPriceRow('Arbeitslohn Netto:', totals.laborNet);
      if (totals.travelCost > 0) addPriceRow('Anfahrt Netto:', totals.travelCost);
      if (totals.materialCost > 0) addPriceRow('Materialkosten Netto:', totals.materialCost);
      addPriceRow('Summe Netto:', totals.totalNet);
      addPriceRow(`zzgl. ${totals.vatRate} % MwSt.:`, totals.vatAmount);
      addPriceRow('GESAMTBETRAG (inkl. MwSt.):', totals.totalGross, true);
    }

    children.push(
      new Paragraph({ text: '', spacing: { after: 140 } }),
      new Table({
        width: { size: CONTENT_W, type: WidthType.DXA },
        columnWidths: [sumLeftW, sumRightW],
        rows: summaryRows,
      })
    );

    // --------------------------------------------------------------------------
    // 6. UNTERSCHRIFTEN (mit keepNext + proportionalem Seitenverhältnis)
    // --------------------------------------------------------------------------
    children.push(
      new Paragraph({
        keepNext: true,
        children: [
          new TextRun({
            text: 'Die fachgerechte Ausführung der aufgeführten Leistungen sowie der angegebene Zeit- und Materialaufwand werden hiermit bestätigt.',
            size: 17,
            italics: true,
            color: SLATE_MUTED,
            font: 'Calibri',
          }),
        ],
        spacing: { before: 240, after: 120 },
      })
    );

    const sig1Img = report.sigContractorData ? await normalizeImageForOffice(report.sigContractorData, 'png') : null;
    const sig2Img = report.sigCustomerData ? await normalizeImageForOffice(report.sigCustomerData, 'png') : null;

    const halfW = Math.floor(CONTENT_W / 2);
    const halfRightW = CONTENT_W - halfW;

    const buildSigCell = (title, place, imgObj, cellW) => {
      const cellChildren = [
        new Paragraph({
          children: [new TextRun({ text: title, bold: true, size: 18, color: SLATE_DARK, font: 'Calibri' })],
          spacing: { after: 30 },
        }),
        new Paragraph({
          children: [new TextRun({ text: place || 'Ort, Datum', size: 17, color: SLATE_MUTED, font: 'Calibri' })],
          spacing: { after: 60 },
        }),
      ];

      if (imgObj) {
        const bytes = dataUrlToUint8Array(imgObj.dataUrl);
        const sigAspect = imgObj.width / Math.max(1, imgObj.height);
        const sigH = 56;
        const sigW = Math.min(180, Math.round(sigH * sigAspect));
        cellChildren.push(
          new Paragraph({
            children: [new ImageRun({ data: bytes, transformation: { width: sigW, height: sigH } })],
            spacing: { after: 40 },
          })
        );
      } else {
        cellChildren.push(new Paragraph({ text: '', spacing: { before: 520, after: 40 } }));
      }

      cellChildren.push(
        new Paragraph({
          border: { top: { style: BorderStyle.SINGLE, size: 6, color: SLATE_MUTED, space: 4 } },
          children: [new TextRun({ text: 'Unterschrift', size: 15, color: SLATE_MUTED, font: 'Calibri' })],
        })
      );

      return new TableCell({
        borders: cellBorders,
        width: { size: cellW, type: WidthType.DXA },
        margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: cellChildren,
      });
    };

    children.push(
      new Table({
        width: { size: CONTENT_W, type: WidthType.DXA },
        columnWidths: [halfW, halfRightW],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              buildSigCell(`Auftragnehmer (${report.company.name || 'Firma'})`, report.sigPlaceContractor, sig1Img, halfW),
              buildSigCell('Auftraggeber (Kunde)', report.sigPlaceCustomer, sig2Img, halfRightW),
            ],
          }),
        ],
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: 'Sollten noch Fragen aufkommen, bin ich jederzeit gerne persönlich für Sie da.',
            size: 18,
            color: SLATE_TEXT,
            font: 'Calibri',
          }),
        ],
        spacing: { before: 200, after: 0 },
      }),
      new Paragraph({ text: '' }),
      new Paragraph({ text: '' }),
      new Paragraph({
        children: [
          new TextRun({
            text: 'Mit freundlichen Grüssen',
            size: 18,
            color: SLATE_TEXT,
            font: 'Calibri',
          }),
        ],
        spacing: { after: 0 },
      }),
      new Paragraph({ text: '' }),
      new Paragraph({
        children: [
          new TextRun({
            text: 'Edwin Felten',
            size: 18,
            color: SLATE_DARK,
            font: 'Calibri',
          }),
        ],
        spacing: { after: 120 },
      })
    );

    // --------------------------------------------------------------------------
    // 7. FOTO-DOKUMENTATION (Eigene Seite, platzsparendes 2-Spalten-Raster)
    // --------------------------------------------------------------------------
    if (report.photos.length > 0) {
      children.push(
        new Paragraph({
          pageBreakBefore: true,
          keepNext: true,
          border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: BRAND, space: 4 } },
          children: [
            new TextRun({
              text: `FOTO-DOKUMENTATION • Beleg-Nr. ${report.docId}`,
              bold: true,
              size: 24,
              color: BRAND,
              font: 'Calibri',
            }),
          ],
          spacing: { after: 200 },
        })
      );

      const photoCards = [];
      for (let i = 0; i < report.photos.length; i++) {
        const ph = report.photos[i];
        const norm = await normalizeImageForOffice(ph.dataUrl || '', 'jpeg');
        if (norm) {
          photoCards.push({ index: i + 1, ph, norm });
        }
      }

      const buildPhotoCell = (card, cellW) => {
        if (!card) {
          return new TableCell({
            width: { size: cellW, type: WidthType.DXA },
            borders: noBorders,
            children: [new Paragraph({ text: '' })],
          });
        }
        const { index, ph, norm } = card;
        const bytes = dataUrlToUint8Array(norm.dataUrl);
        const aspect = norm.width / Math.max(1, norm.height);
        const maxW = 290;
        const maxH = 210;
        let w = maxW;
        let h = Math.round(w / aspect);
        if (h > maxH) {
          h = maxH;
          w = Math.round(h * aspect);
        }

        const tagStr = ph.tag ? `[${ph.tag}] ` : '';
        const metaStr = [ph.timestamp, ph.gpsText ? `GPS: ${ph.gpsText}` : ''].filter(Boolean).join(' • ');

        return new TableCell({
          width: { size: cellW, type: WidthType.DXA },
          borders: cellBorders,
          shading: { type: ShadingType.CLEAR, fill: ZEBRA },
          margins: { top: 100, bottom: 100, left: 100, right: 100 },
          verticalAlign: VerticalAlign.TOP,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new ImageRun({ data: bytes, transformation: { width: w, height: h } })],
              spacing: { after: 70 },
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: `Foto ${index}: ${tagStr}${ph.caption || 'Baustellenaufnahme'}`,
                  bold: true,
                  size: 17,
                  color: SLATE_DARK,
                  font: 'Calibri',
                }),
              ],
            }),
            ...(metaStr
              ? [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: metaStr,
                        size: 14,
                        color: SLATE_MUTED,
                        font: 'Calibri',
                      }),
                    ],
                    spacing: { before: 15 },
                  }),
                ]
              : []),
          ],
        });
      };

      const photoRows = [];
      for (let i = 0; i < photoCards.length; i += 2) {
        photoRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              buildPhotoCell(photoCards[i], halfW),
              buildPhotoCell(photoCards[i + 1] || null, halfRightW),
            ],
          })
        );
      }

      if (photoRows.length > 0) {
        children.push(
          new Table({
            width: { size: CONTENT_W, type: WidthType.DXA },
            columnWidths: [halfW, halfRightW],
            rows: photoRows,
          })
        );
      }
    }

    // --------------------------------------------------------------------------
    // 8. DOKUMENT MIT DIN-A4-RÄNDERN & FUSSZEILE ERSTELLEN
    // --------------------------------------------------------------------------
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 }, // DIN A4 Hochformat
              margin: { top: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN, right: PAGE_MARGIN },
            },
          },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  border: { top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_CLR, space: 4 } },
                  spacing: { after: 40 },
                  children: [
                    new TextRun({
                      text: 'Sparkasse Trier  DE 48 5855 0130 0001 0876 59  (BIC TRISDE55XXX) USTD-ID-Nr. DE 309493189       St. Nr. Finanzamt: 4204031668',
                      size: 14,
                      color: SLATE_MUTED,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: `${report.company.name || 'Schreinerei Edwin Felten'}  •  Beleg ${report.docId} vom ${germanDate}  •  Seite `,
                      size: 15,
                      color: SLATE_MUTED,
                      font: 'Calibri',
                    }),
                    new TextRun({ children: [PageNumber.CURRENT], size: 15, color: SLATE_MUTED, font: 'Calibri' }),
                    new TextRun({ text: ' von ', size: 15, color: SLATE_MUTED, font: 'Calibri' }),
                    new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 15, color: SLATE_MUTED, font: 'Calibri' }),
                  ],
                }),
              ],
            }),
          },
          children,
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const safeCust = sanitizeFilename(report.kunde || 'Kunde');
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}_${sanitizeFilename(report.datum)}.docx`;
    return { blob, filename };
  }

  async function exportToWord(timeModeOverride = null) {
    try {
      showToast('Word-Dokument (.docx) wird erstellt...', 'info');
      const { blob, filename } = await createWordBlobAndFilename(timeModeOverride);
      triggerDownload(blob, filename);
      showToast(`Word-Dokument „${filename}“ heruntergeladen.`, 'success');
    } catch (err) {
      console.error('Fehler beim Word-Export:', err);
      showToast(`Word-Export fehlgeschlagen: ${err.message || err}`, 'error');
    }
  }

  // ============================================================================
  // DRUCKANSICHT, AUSGABE-HUB & TEILEN
  // ============================================================================

  function prepareAndPrint() {
    syncHeaderPrintMirrors();
    const report = getActiveReportSnapshot();
    const setSigImg = (imgId, boxId, dataUrl) => {
      const img = document.getElementById(imgId);
      const box = document.getElementById(boxId);
      if (!img || !box) return;
      if (dataUrl && dataUrl.includes(',')) {
        img.src = dataUrl;
        box.classList.add('has-print-img');
      } else {
        img.removeAttribute('src');
        box.classList.remove('has-print-img');
      }
    };
    setSigImg('print-sig-img-contractor', 'sig-box-contractor', report.sigContractorData);
    setSigImg('print-sig-img-customer', 'sig-box-customer', report.sigCustomerData);
    window.print();
  }

  function buildShareSummaryText(report) {
    const totals = report.totals;
    const lines = [
      `Leistungsnachweis ${report.docId} vom ${formatDateGerman(report.datum)}`,
      `Firma: ${report.company.name || 'Schreinerei Edwin Felten'}`,
      report.kunde ? `Kunde: ${report.kunde}` : null,
      report.projekt ? `Projekt: ${report.projekt}` : null,
      report.adresse ? `Einsatzort: ${report.adresse}` : null,
      '',
      'Leistungen:',
      ...report.positions.map(
        (p) =>
          `${p.index}. ${p.task || 'Arbeit'} (${p.isFlat ? 'Pauschale' : `${p.hhmm} Std.`} / ${p.qualification})${
            p.material ? ` – Material: ${p.material}` : ''
          }`
      ),
      '',
      `Gesamt-Arbeitszeit: ${formatHHMM(totals.totalNetMinutes)} Std. (${formatDecimalHours(totals.totalNetMinutes)} h)`,
    ].filter((l) => l !== null);

    if (report.showPrices) {
      lines.push(`Gesamtbetrag (inkl. ${totals.vatRate}% MwSt.): ${formatEuro(totals.totalGross)}`);
    }
    return lines.join('\n');
  }

  function updateHubTimeModeButtons() {
    const mode = uiPrefs?.wordTimeMode || 'full';
    document.querySelectorAll('#hub-time-mode-group .hub-time-btn').forEach((btn) => {
      const isSelected = btn.dataset.hubTimeMode === mode;
      btn.classList.toggle('border-brand-600', isSelected);
      btn.classList.toggle('bg-brand-50', isSelected);
      btn.classList.toggle('text-brand-900', isSelected);
      btn.classList.toggle('border-slate-200', !isSelected);
      btn.classList.toggle('bg-white', !isSelected);
      btn.classList.toggle('text-slate-700', !isSelected);
    });
  }

  function refreshOutputHubChecklist() {
    const report = getActiveReportSnapshot();
    const totals = report.totals;

    const badge = document.getElementById('hub-doc-badge');
    if (badge) badge.textContent = report.docId;

    const sub = document.getElementById('hub-doc-subtitle');
    if (sub) sub.textContent = `${report.kunde || 'Ohne Kundennamen'} • ${formatDateGerman(report.datum)}`;

    const sumEl = document.getElementById('hub-total-summary');
    if (sumEl) sumEl.textContent = `${formatHHMM(totals.totalNetMinutes)} Std. (${formatDecimalHours(totals.totalNetMinutes)} h)`;

    const hubLvFilter = document.getElementById('hub-filter-lv-only');
    if (hubLvFilter) hubLvFilter.checked = Boolean(report.wordOnlyLv);

    const hubPriceToggle = document.getElementById('hub-toggle-prices');
    const mainPriceToggle = document.getElementById('toggle-show-prices');
    if (hubPriceToggle) hubPriceToggle.checked = report.showPrices;
    if (mainPriceToggle) mainPriceToggle.checked = report.showPrices;

    const grid = document.getElementById('hub-checklist-grid');
    if (grid) {
      const checks = [
        { label: 'Kunde', ok: Boolean(report.kunde) },
        { label: `${report.positions.length} Pos.`, ok: report.positions.length > 0 },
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
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }">
            <span class="w-2 h-2 rounded-full ${c.ok ? 'bg-emerald-500' : 'bg-amber-500'}"></span>
            <span class="font-semibold truncate">${c.label}</span>
          </div>`
        )
        .join('');
    }

    const previewTextarea = document.getElementById('share-preview-text');
    if (previewTextarea) previewTextarea.value = buildShareSummaryText(report);

    const attBox = document.getElementById('share-attachments-box');
    const attLbl = document.getElementById('share-attachments-label');
    if (attBox) {
      if (report.photos.length > 0) {
        attBox.classList.remove('hidden');
        if (attLbl) attLbl.textContent = `${report.photos.length} Foto(s) als Anhang verfügbar:`;
      } else {
        attBox.classList.add('hidden');
      }
    }
    updateHubTimeModeButtons();
  }

  function openOutputHubModal(openPreview = false) {
    const modal = document.getElementById('output-hub-modal');
    if (!modal) return;
    refreshOutputHubChecklist();
    const previewBox = document.getElementById('hub-share-preview-box');
    if (previewBox) {
      previewBox.classList.toggle('hidden', !openPreview);
    }
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    refreshIcons();
  }

  function closeOutputHubModal() {
    const modal = document.getElementById('output-hub-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  async function shareCurrentReport() {
    const report = getActiveReportSnapshot();
    const text = buildShareSummaryText(report);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Leistungsnachweis ${report.docId}`, text });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    openOutputHubModal(true);
  }

  // ============================================================================
  // CSV-EXPORT (.CSV) - OHNE FOTOS (UTF-8 mit BOM, Excel-DE-kompatibel)
  // ============================================================================

  function escapeCsvField(val) {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/[;"\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function createCsvBlobAndFilename() {
    const report = getActiveReportSnapshot();
    const onlyLv = Boolean(document.getElementById('hub-filter-lv-only')?.checked ?? report.wordOnlyLv);
    if (onlyLv) {
      const filteredRaw = (currentReport.positionen || []).filter((p) => (p.lv === 'N' ? 'N' : 'J') === 'J');
      if (filteredRaw.length === 0) {
        throw new Error('Keine Positionen mit LV = J für die CSV-Ausgabe vorhanden.');
      }
      report.positions = report.positions.filter((p) => p.lv === 'J');
      report.totals = getReportBillingTotals({ ...currentReport, positionen: filteredRaw });
    }

    const germanDate = formatDateGerman(report.datum);
    const showPrices = report.showPrices;
    const totals = report.totals;

    const headers = [
      'Beleg-Nr.',
      'Datum',
      'Kunde',
      'Projekt',
      'Einsatzort',
      'Pos.',
      'Start',
      'Ende',
      'Pause (Min.)',
      'Dauer (HH:MM)',
      'Dauer (Std. dez.)',
      'Qualifikation',
      'LV',
      'Ausgeführte Tätigkeit',
      'Material',
      'Sonstiges / Hinweis',
    ];
    if (showPrices) {
      headers.push('Stundensatz (€ netto)', 'Betrag (€ netto)');
    }

    const rows = [headers.map(escapeCsvField).join(';')];

    report.positions.forEach((p) => {
      const cols = [
        report.docId,
        germanDate,
        report.kunde || '',
        report.projekt || '',
        report.adresse || '',
        p.index,
        p.start || '',
        p.end || '',
        p.pause,
        p.isFlat ? 'Pauschale' : p.hhmm,
        p.isFlat ? '' : p.decimalHours,
        p.qualification,
        p.lv,
        p.task || '',
        p.material || '',
        p.notes || '',
      ];
      if (showPrices) {
        cols.push(
          p.rate.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          p.lineNet.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        );
      }
      rows.push(cols.map(escapeCsvField).join(';'));
    });

    // Summenzeile
    const sumCols = [
      report.docId,
      germanDate,
      report.kunde || '',
      report.projekt || '',
      report.adresse || '',
      'SUMME',
      '',
      '',
      '',
      formatHHMM(totals.totalNetMinutes),
      formatDecimalHours(totals.totalNetMinutes),
      '',
      '',
      `Gesamt (${report.positions.length} Pos.)`,
      '',
      '',
    ];
    if (showPrices) {
      sumCols.push(
        '',
        totals.laborNet.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      );
    }
    rows.push(sumCols.map(escapeCsvField).join(';'));

    // BOM (\uFEFF) für korrekte Umlaute in Excel
    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const safeCust = sanitizeFilename(report.kunde || 'Kunde');
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}_${sanitizeFilename(report.datum)}.csv`;
    return { blob, filename };
  }

  function exportToCsv() {
    try {
      showToast('CSV-Datei (.csv) wird erstellt...', 'info');
      const { blob, filename } = createCsvBlobAndFilename();
      triggerDownload(blob, filename);
      showToast(`CSV-Datei „${filename}“ heruntergeladen.`, 'success');
    } catch (err) {
      console.error('Fehler beim CSV-Export:', err);
      showToast(`CSV-Export fehlgeschlagen: ${err.message || err}`, 'error');
    }
  }

  window.calcWrappedLines = calcWrappedLines;
  window.createExcelBufferAndFilename = createExcelBufferAndFilename;
  window.exportToExcel = exportToExcel;
  window.createWordBlobAndFilename = createWordBlobAndFilename;
  window.exportToWord = exportToWord;
  window.createCsvBlobAndFilename = createCsvBlobAndFilename;
  window.exportToCsv = exportToCsv;
  window.prepareAndPrint = prepareAndPrint;
  window.openOutputHubModal = openOutputHubModal;
  window.closeOutputHubModal = closeOutputHubModal;
  window.refreshOutputHubChecklist = refreshOutputHubChecklist;
  window.shareCurrentReport = shareCurrentReport;
  window.openWordExportModal = () => openOutputHubModal(false);
})();
