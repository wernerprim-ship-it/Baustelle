/**
 * js/export.js
 * Komplettes Export-, Druck- & Versand-Modul für Leistungsnachweis 13-12-26 Cloud
 */
(function () {
  'use strict';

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
        const canvas = document.createElement('canvas');
        try {
          const w = img.naturalWidth || img.width || 400;
          const h = img.naturalHeight || img.height || 300;
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));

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
          canvas.width = 0;
          canvas.height = 0;
          resolve({
            base64,
            dataUrl: outDataUrl,
            extension: preferredType === 'jpeg' ? 'jpeg' : 'png',
            width: targetW,
            height: targetH,
          });
        } catch (err) {
          canvas.width = 0;
          canvas.height = 0;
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
    const totals = report.totals;
    const germanDate = formatDateGerman(report.datum);

    const workbook = new window.ExcelJS.Workbook();
    workbook.creator = report.company?.name || 'Leistungsnachweis App';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Leistungsnachweis', {
      views: [{ showGridLines: false }],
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
      const photoSheet = workbook.addWorksheet('Foto-Dokumentation', {
        views: [{ showGridLines: false }],
      });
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
  // WORD-EXPORT (.DOCX) - OPTIMIERTE KOPFZEILE, CANT-SPLIT & FOTO-ASPECT-FIX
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
    const totals = report.totals;
    const germanDate = formatDateGerman(report.datum);
    const timeMode = timeModeOverride || report.timeMode || 'full';
    const showPrices = report.showPrices;

    // Farbpalette
    const BRAND = '1E3A8A';      // Dunkelblau
    const BRAND_SOFT = 'EFF6FF'; // Hellblau
    const SLATE_DARK = '0F172A';
    const SLATE_TEXT = '334155';
    const SLATE_MUTED = '64748B';
    const ZEBRA = 'F8FAFC';
    const BORDER_CLR = 'CBD5E1';
    const BORDER_SOFT = 'E2E8F0';
    const GREEN_BG = 'ECFDF5';
    const GREEN_TXT = '065F46';

    const noBorders = {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    };

    const horizontalOnlyBorder = {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    };

    const softBoxBorders = {
      top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
    };

    const cellMargins = { top: 90, bottom: 90, left: 110, right: 110 };

    const children = [];

    // --------------------------------------------------------------------------
    // 1. BRIEFKOPF (Logo links 55%, Firmendaten rechts 45%)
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

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 55, type: WidthType.PERCENTAGE },
                borders: {
                  ...noBorders,
                  bottom: { style: BorderStyle.SINGLE, size: 16, color: BRAND },
                },
                margins: { top: 0, bottom: 120, left: 0, right: 120 },
                verticalAlign: VerticalAlign.BOTTOM,
                children: leftHeaderChildren,
              }),
              new TableCell({
                width: { size: 45, type: WidthType.PERCENTAGE },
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
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 65, type: WidthType.PERCENTAGE },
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
                width: { size: 35, type: WidthType.PERCENTAGE },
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
    // 3. AUFTRAGSDATEN-KARTE (kompaktere Labelspalte 22%, keine Gitterlinien)
    // --------------------------------------------------------------------------
    const buildMetaRow = (label, value, isLast = false) =>
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: ZEBRA },
            borders: isLast ? noBorders : horizontalOnlyBorder,
            margins: { top: 75, bottom: 75, left: 100, right: 80 },
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 18, color: SLATE_TEXT, font: 'Calibri' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 78, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: isLast ? noBorders : horizontalOnlyBorder,
            margins: { top: 75, bottom: 75, left: 120, right: 100 },
            verticalAlign: VerticalAlign.CENTER,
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
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          buildMetaRow('Kunde / Auftraggeber', report.kunde),
          buildMetaRow('Projekt / Bauvorhaben', report.projekt),
          buildMetaRow('Einsatzort / Adresse', report.adresse, true),
        ],
      }),
      new Paragraph({ text: '', spacing: { after: 180 } })
    );

    // --------------------------------------------------------------------------
    // 4. POSITIONSTABELLE (OHNE SPALTE "SONSTIGES" & OHNE GITTERLINIEN)
    // --------------------------------------------------------------------------
    const columns = [{ key: 'pos', label: 'Pos.', align: AlignmentType.CENTER, w: 5 }];

    if (timeMode === 'full') {
      columns.push(
        { key: 'start', label: 'Start', align: AlignmentType.CENTER, w: 8 },
        { key: 'end', label: 'Ende', align: AlignmentType.CENTER, w: 8 },
        { key: 'pause', label: 'Pause', align: AlignmentType.CENTER, w: 6 },
        { key: 'dur', label: 'Dauer', align: AlignmentType.CENTER, w: 12 }
      );
    } else if (timeMode === 'duration_only') {
      columns.push({ key: 'dur', label: 'Dauer', align: AlignmentType.CENTER, w: 14 });
    }

    columns.push(
      { key: 'qual', label: 'Qualifikation', align: AlignmentType.LEFT, w: 14 },
      { key: 'task', label: 'Ausgeführte Tätigkeit', align: AlignmentType.LEFT, w: 0 },
      { key: 'mat', label: 'Material', align: AlignmentType.LEFT, w: 20 }
    );

    if (showPrices) {
      columns.push({ key: 'net', label: 'Netto', align: AlignmentType.RIGHT, w: 11 });
    }

    // Restbreite automatisch an "Ausgeführte Tätigkeit" vergeben
    const usedW = columns.reduce((sum, c) => sum + c.w, 0);
    const taskCol = columns.find((c) => c.key === 'task');
    if (taskCol) taskCol.w = Math.max(20, 100 - usedW);

    const tableRows = [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: columns.map(
          (col) =>
            new TableCell({
              width: { size: col.w, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: BRAND },
              borders: noBorders,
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
              borders: horizontalOnlyBorder,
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
            children: columns.map((col) => {
              const rawVal = String(valueMap[col.key] ?? '-');
              const lines = rawVal.split(/\r?\n/);
              return new TableCell({
                width: { size: col.w, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: bg },
                borders: horizontalOnlyBorder,
                margins: cellMargins,
                verticalAlign: VerticalAlign.TOP,
                children: lines.map(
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
                ),
              });
            }),
          })
        );
      });
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: tableRows,
      })
    );

    // --------------------------------------------------------------------------
    // 5. SUMMEN- & ABRECHNUNGSBLOCK (ebenfalls ohne vertikale Gitterlinien)
    // --------------------------------------------------------------------------
    const summaryRows = [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 65, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: BRAND_SOFT },
            borders: horizontalOnlyBorder,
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
            width: { size: 35, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: BRAND_SOFT },
            borders: horizontalOnlyBorder,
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

    if (showPrices) {
      const addPriceRow = (lbl, val, isTotal = false) => {
        summaryRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 65, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: isTotal ? GREEN_BG : 'FFFFFF' },
                borders: isTotal ? noBorders : horizontalOnlyBorder,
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
                width: { size: 35, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: isTotal ? GREEN_BG : 'FFFFFF' },
                borders: isTotal ? noBorders : horizontalOnlyBorder,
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
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: summaryRows,
      })
    );

    // --------------------------------------------------------------------------
    // 6. UNTERSCHRIFTEN (weicher Rahmen, cantSplit)
    // --------------------------------------------------------------------------
    children.push(
      new Paragraph({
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

    const buildSigCell = (title, place, imgObj) => {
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
        cellChildren.push(
          new Paragraph({
            children: [new ImageRun({ data: bytes, transformation: { width: 170, height: 64 } })],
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
        borders: softBoxBorders,
        width: { size: 50, type: WidthType.PERCENTAGE },
        margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: cellChildren,
      });
    };

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              buildSigCell(`Auftragnehmer (${report.company.name || 'Firma'})`, report.sigPlaceContractor, sig1Img),
              buildSigCell('Auftraggeber (Kunde)', report.sigPlaceCustomer, sig2Img),
            ],
          }),
        ],
      })
    );

    // --------------------------------------------------------------------------
    // 7. FOTO-DOKUMENTATION (Eigene Seite, cantSplit & Hochformat-Aspect-Fix)
    // --------------------------------------------------------------------------
    if (report.photos.length > 0) {
      children.push(
        new Paragraph({
          pageBreakBefore: true,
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

      for (let i = 0; i < report.photos.length; i++) {
        const ph = report.photos[i];
        const norm = await normalizeImageForOffice(ph.dataUrl || '', 'jpeg');
        if (norm) {
          const bytes = dataUrlToUint8Array(norm.dataUrl);
          const aspect = norm.width / Math.max(1, norm.height);
          const maxW = 390;
          const maxH = 260;
          let w = maxW;
          let h = Math.round(w / aspect);
          if (h > maxH) {
            h = maxH;
            w = Math.round(h * aspect);
          }

          const tagStr = ph.tag ? `[${ph.tag}] ` : '';
          const metaStr = [ph.timestamp, ph.gpsText ? `GPS: ${ph.gpsText}` : ''].filter(Boolean).join(' • ');

          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  cantSplit: true,
                  children: [
                    new TableCell({
                      borders: softBoxBorders,
                      shading: { type: ShadingType.CLEAR, fill: ZEBRA },
                      margins: { top: 120, bottom: 120, left: 120, right: 120 },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [new ImageRun({ data: bytes, transformation: { width: w, height: h } })],
                          spacing: { after: 80 },
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({
                              text: `Foto ${i + 1}: ${tagStr}${ph.caption || 'Baustellenaufnahme'}`,
                              bold: true,
                              size: 18,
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
                                    size: 15,
                                    color: SLATE_MUTED,
                                    font: 'Calibri',
                                  }),
                                ],
                                spacing: { before: 20 },
                              }),
                            ]
                          : []),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new Paragraph({ text: '', spacing: { after: 160 } })
          );
        }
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
              margin: { top: 720, bottom: 720, left: 720, right: 720 }, // ~1,27 cm Rand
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
                      text: 'Homepage: www.schreinerei-felten.com  Sparkasse Trier  DE 48 5855 0130 0001 0876 59  (BIC TRISDE55XXX) St. Nr. Finanzamt: 4204031668',
                      size: 13,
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
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}.docx`;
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
    lines.push('', 'Für Rückfragen bin ich jederzeit gerne persönlich für Sie da.');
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

  window.calcWrappedLines = calcWrappedLines;
  window.createExcelBufferAndFilename = createExcelBufferAndFilename;
  window.exportToExcel = exportToExcel;
  window.createWordBlobAndFilename = createWordBlobAndFilename;
  window.exportToWord = exportToWord;
  window.prepareAndPrint = prepareAndPrint;
  window.openOutputHubModal = openOutputHubModal;
  window.closeOutputHubModal = closeOutputHubModal;
  window.refreshOutputHubChecklist = refreshOutputHubChecklist;
  window.shareCurrentReport = shareCurrentReport;
  window.openWordExportModal = () => openOutputHubModal(false);
})();
/**
 * js/export.js
 * Komplettes Export-, Druck- & Versand-Modul für Leistungsnachweis 13-12-26 Cloud
 */
(function () {
  'use strict';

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
        const canvas = document.createElement('canvas');
        try {
          const w = img.naturalWidth || img.width || 400;
          const h = img.naturalHeight || img.height || 300;
          const maxDim = 1200;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));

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
          canvas.width = 0;
          canvas.height = 0;
          resolve({
            base64,
            dataUrl: outDataUrl,
            extension: preferredType === 'jpeg' ? 'jpeg' : 'png',
            width: targetW,
            height: targetH,
          });
        } catch (err) {
          canvas.width = 0;
          canvas.height = 0;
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
    const totals = report.totals;
    const germanDate = formatDateGerman(report.datum);

    const workbook = new window.ExcelJS.Workbook();
    workbook.creator = report.company?.name || 'Leistungsnachweis App';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Leistungsnachweis', {
      views: [{ showGridLines: false }],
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
      const photoSheet = workbook.addWorksheet('Foto-Dokumentation', {
        views: [{ showGridLines: false }],
      });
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
  // WORD-EXPORT (.DOCX) - OPTIMIERTE KOPFZEILE, CANT-SPLIT & FOTO-ASPECT-FIX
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
    const totals = report.totals;
    const germanDate = formatDateGerman(report.datum);
    const timeMode = timeModeOverride || report.timeMode || 'full';
    const showPrices = report.showPrices;

    // Farbpalette
    const BRAND = '1E3A8A';      // Dunkelblau
    const BRAND_SOFT = 'EFF6FF'; // Hellblau
    const SLATE_DARK = '0F172A';
    const SLATE_TEXT = '334155';
    const SLATE_MUTED = '64748B';
    const ZEBRA = 'F8FAFC';
    const BORDER_CLR = 'CBD5E1';
    const BORDER_SOFT = 'E2E8F0';
    const GREEN_BG = 'ECFDF5';
    const GREEN_TXT = '065F46';

    const noBorders = {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    };

    const horizontalOnlyBorder = {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    };

    const softBoxBorders = {
      top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
      right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_SOFT },
    };

    const cellMargins = { top: 90, bottom: 90, left: 110, right: 110 };

    const children = [];

    // --------------------------------------------------------------------------
    // 1. BRIEFKOPF (Logo links 55%, Firmendaten rechts 45%)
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

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 55, type: WidthType.PERCENTAGE },
                borders: {
                  ...noBorders,
                  bottom: { style: BorderStyle.SINGLE, size: 16, color: BRAND },
                },
                margins: { top: 0, bottom: 120, left: 0, right: 120 },
                verticalAlign: VerticalAlign.BOTTOM,
                children: leftHeaderChildren,
              }),
              new TableCell({
                width: { size: 45, type: WidthType.PERCENTAGE },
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
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 65, type: WidthType.PERCENTAGE },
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
                width: { size: 35, type: WidthType.PERCENTAGE },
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
    // 3. AUFTRAGSDATEN-KARTE (kompaktere Labelspalte 22%, keine Gitterlinien)
    // --------------------------------------------------------------------------
    const buildMetaRow = (label, value, isLast = false) =>
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 22, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: ZEBRA },
            borders: isLast ? noBorders : horizontalOnlyBorder,
            margins: { top: 75, bottom: 75, left: 100, right: 80 },
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 18, color: SLATE_TEXT, font: 'Calibri' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 78, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: isLast ? noBorders : horizontalOnlyBorder,
            margins: { top: 75, bottom: 75, left: 120, right: 100 },
            verticalAlign: VerticalAlign.CENTER,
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
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          buildMetaRow('Kunde / Auftraggeber', report.kunde),
          buildMetaRow('Projekt / Bauvorhaben', report.projekt),
          buildMetaRow('Einsatzort / Adresse', report.adresse, true),
        ],
      }),
      new Paragraph({ text: '', spacing: { after: 180 } })
    );

    // --------------------------------------------------------------------------
    // 4. POSITIONSTABELLE (OHNE SPALTE "SONSTIGES" & OHNE GITTERLINIEN)
    // --------------------------------------------------------------------------
    const columns = [{ key: 'pos', label: 'Pos.', align: AlignmentType.CENTER, w: 5 }];

    if (timeMode === 'full') {
      columns.push(
        { key: 'start', label: 'Start', align: AlignmentType.CENTER, w: 8 },
        { key: 'end', label: 'Ende', align: AlignmentType.CENTER, w: 8 },
        { key: 'pause', label: 'Pause', align: AlignmentType.CENTER, w: 6 },
        { key: 'dur', label: 'Dauer', align: AlignmentType.CENTER, w: 12 }
      );
    } else if (timeMode === 'duration_only') {
      columns.push({ key: 'dur', label: 'Dauer', align: AlignmentType.CENTER, w: 14 });
    }

    columns.push(
      { key: 'qual', label: 'Qualifikation', align: AlignmentType.LEFT, w: 14 },
      { key: 'task', label: 'Ausgeführte Tätigkeit', align: AlignmentType.LEFT, w: 0 },
      { key: 'mat', label: 'Material', align: AlignmentType.LEFT, w: 20 }
    );

    if (showPrices) {
      columns.push({ key: 'net', label: 'Netto', align: AlignmentType.RIGHT, w: 11 });
    }

    // Restbreite automatisch an "Ausgeführte Tätigkeit" vergeben
    const usedW = columns.reduce((sum, c) => sum + c.w, 0);
    const taskCol = columns.find((c) => c.key === 'task');
    if (taskCol) taskCol.w = Math.max(20, 100 - usedW);

    const tableRows = [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: columns.map(
          (col) =>
            new TableCell({
              width: { size: col.w, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: BRAND },
              borders: noBorders,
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
              borders: horizontalOnlyBorder,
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
            children: columns.map((col) => {
              const rawVal = String(valueMap[col.key] ?? '-');
              const lines = rawVal.split(/\r?\n/);
              return new TableCell({
                width: { size: col.w, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: bg },
                borders: horizontalOnlyBorder,
                margins: cellMargins,
                verticalAlign: VerticalAlign.TOP,
                children: lines.map(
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
                ),
              });
            }),
          })
        );
      });
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: tableRows,
      })
    );

    // --------------------------------------------------------------------------
    // 5. SUMMEN- & ABRECHNUNGSBLOCK (ebenfalls ohne vertikale Gitterlinien)
    // --------------------------------------------------------------------------
    const summaryRows = [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 65, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: BRAND_SOFT },
            borders: horizontalOnlyBorder,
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
            width: { size: 35, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: BRAND_SOFT },
            borders: horizontalOnlyBorder,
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

    if (showPrices) {
      const addPriceRow = (lbl, val, isTotal = false) => {
        summaryRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 65, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: isTotal ? GREEN_BG : 'FFFFFF' },
                borders: isTotal ? noBorders : horizontalOnlyBorder,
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
                width: { size: 35, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: isTotal ? GREEN_BG : 'FFFFFF' },
                borders: isTotal ? noBorders : horizontalOnlyBorder,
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
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: summaryRows,
      })
    );

    // --------------------------------------------------------------------------
    // 6. UNTERSCHRIFTEN (weicher Rahmen, cantSplit)
    // --------------------------------------------------------------------------
    children.push(
      new Paragraph({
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

    const buildSigCell = (title, place, imgObj) => {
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
        cellChildren.push(
          new Paragraph({
            children: [new ImageRun({ data: bytes, transformation: { width: 170, height: 64 } })],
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
        borders: softBoxBorders,
        width: { size: 50, type: WidthType.PERCENTAGE },
        margins: { top: 100, bottom: 100, left: 140, right: 140 },
        children: cellChildren,
      });
    };

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              buildSigCell(`Auftragnehmer (${report.company.name || 'Firma'})`, report.sigPlaceContractor, sig1Img),
              buildSigCell('Auftraggeber (Kunde)', report.sigPlaceCustomer, sig2Img),
            ],
          }),
        ],
      })
    );

    // --------------------------------------------------------------------------
    // 7. FOTO-DOKUMENTATION (Eigene Seite, cantSplit & Hochformat-Aspect-Fix)
    // --------------------------------------------------------------------------
    if (report.photos.length > 0) {
      children.push(
        new Paragraph({
          pageBreakBefore: true,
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

      for (let i = 0; i < report.photos.length; i++) {
        const ph = report.photos[i];
        const norm = await normalizeImageForOffice(ph.dataUrl || '', 'jpeg');
        if (norm) {
          const bytes = dataUrlToUint8Array(norm.dataUrl);
          const aspect = norm.width / Math.max(1, norm.height);
          const maxW = 390;
          const maxH = 260;
          let w = maxW;
          let h = Math.round(w / aspect);
          if (h > maxH) {
            h = maxH;
            w = Math.round(h * aspect);
          }

          const tagStr = ph.tag ? `[${ph.tag}] ` : '';
          const metaStr = [ph.timestamp, ph.gpsText ? `GPS: ${ph.gpsText}` : ''].filter(Boolean).join(' • ');

          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  cantSplit: true,
                  children: [
                    new TableCell({
                      borders: softBoxBorders,
                      shading: { type: ShadingType.CLEAR, fill: ZEBRA },
                      margins: { top: 120, bottom: 120, left: 120, right: 120 },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [new ImageRun({ data: bytes, transformation: { width: w, height: h } })],
                          spacing: { after: 80 },
                        }),
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new TextRun({
                              text: `Foto ${i + 1}: ${tagStr}${ph.caption || 'Baustellenaufnahme'}`,
                              bold: true,
                              size: 18,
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
                                    size: 15,
                                    color: SLATE_MUTED,
                                    font: 'Calibri',
                                  }),
                                ],
                                spacing: { before: 20 },
                              }),
                            ]
                          : []),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new Paragraph({ text: '', spacing: { after: 160 } })
          );
        }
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
              margin: { top: 720, bottom: 720, left: 720, right: 720 }, // ~1,27 cm Rand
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
                      text: 'Homepage: www.schreinerei-felten.com  Sparkasse Trier  DE 48 5855 0130 0001 0876 59  (BIC TRISDE55XXX) St. Nr. Finanzamt: 4204031668',
                      size: 13,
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
    const filename = `Leistungsnachweis_${sanitizeFilename(report.docId)}_${safeCust}.docx`;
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
    lines.push('', 'Für Rückfragen bin ich jederzeit gerne persönlich für Sie da.');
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

  window.calcWrappedLines = calcWrappedLines;
  window.createExcelBufferAndFilename = createExcelBufferAndFilename;
  window.exportToExcel = exportToExcel;
  window.createWordBlobAndFilename = createWordBlobAndFilename;
  window.exportToWord = exportToWord;
  window.prepareAndPrint = prepareAndPrint;
  window.openOutputHubModal = openOutputHubModal;
  window.closeOutputHubModal = closeOutputHubModal;
  window.refreshOutputHubChecklist = refreshOutputHubChecklist;
  window.shareCurrentReport = shareCurrentReport;
  window.openWordExportModal = () => openOutputHubModal(false);
})();
