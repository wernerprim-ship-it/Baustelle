/* ==========================================================================
   DATEI: js/export.js
   Word- (.docx), Excel- (.xlsx), CSV-Export & zentrales Ausgabe-/Teilen-Center
   ========================================================================== */

let hubTimeMode = 'full';

function getReportFileBaseName(report) {
  const safeId = (report.id || 'Nachweis').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeKunde = (report.kunde || 'Kunde')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9äöüÄÖÜß_-]/g, '')
    .slice(0, 28);
  const datePart = report.datum || getTodayISO();
  return `Leistungsnachweis_${safeId}_${safeKunde || 'Beleg'}_${datePart}`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

function dataUrlToUint8Array(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes(',')) return null;
  try {
    const base64 = dataUrl.split(',')[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch (e) {
    console.warn('Base64-Konvertierung fehlgeschlagen:', e);
    return null;
  }
}

function getImageFormatFromDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return 'png';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'jpg';
  if (dataUrl.startsWith('data:image/webp')) return 'png';
  return 'png';
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve({ width: 400, height: 300 });
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 400, height: img.naturalHeight || 300 });
    img.onerror = () => resolve({ width: 400, height: 300 });
    img.src = dataUrl;
  });
}

function getEffectiveExportOptions(overrideOptions = {}) {
  const showPrices = typeof overrideOptions.showPrices === 'boolean'
    ? overrideOptions.showPrices
    : (typeof getShowPrices === 'function' ? getShowPrices() : false);
  const timeMode = overrideOptions.timeMode || hubTimeMode || 'full';
  return { showPrices, timeMode };
}

/* ==========================================================================
   1. WORD-EXPORT (.docx)
   ========================================================================== */
async function exportToWord(reportData = null, overrideOptions = {}) {
  if (typeof window.docx === 'undefined') {
    showToast('Word-Bibliothek (docx) wird noch geladen – bitte kurz warten.', 'warning');
    return;
  }

  const report = reportData ? normalizeReport(reportData) : getCurrentReportData();
  const { showPrices, timeMode } = getEffectiveExportOptions(overrideOptions);
  const comp = loadCompanyProfile();
  const calc = calculateReportFinancials(report);
  const round15 = typeof getRound15Enabled === 'function' ? getRound15Enabled() : false;

  const {
    Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
    WidthType, BorderStyle, AlignmentType, ImageRun, ShadingType, VerticalAlign
  } = window.docx;

  const thinBorder = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const darkBorder = { style: BorderStyle.SINGLE, size: 8, color: '0F172A' };
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const cellBorders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };
  const noBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };

  // Logo-Bild aufbereiten
  let logoBytes = null;
  let logoDims = { width: 80, height: 52 };
  if (comp.customLogoDataUrl && !comp.customLogoDataUrl.startsWith('data:image/svg')) {
    logoBytes = dataUrlToUint8Array(comp.customLogoDataUrl);
    const rawDims = await getImageDimensions(comp.customLogoDataUrl);
    const ratio = rawDims.width / Math.max(1, rawDims.height);
    logoDims = { width: Math.min(110, Math.round(52 * ratio)), height: 52 };
  }

  const headerLeftChildren = [];
  if (logoBytes) {
    headerLeftChildren.push(new Paragraph({
      children: [new ImageRun({ data: logoBytes, transformation: logoDims })],
      spacing: { after: 60 }
    }));
  }
  headerLeftChildren.push(
    new Paragraph({
      children: [new TextRun({ text: comp.name || 'Schreinerei Edwin Felten', bold: true, size: 26, color: '0F172A' })],
      spacing: { after: 30 }
    }),
    new Paragraph({
      children: [new TextRun({ text: [comp.street, comp.city].filter(Boolean).join(' • '), size: 18, color: '334155' })],
      spacing: { after: 20 }
    })
  );
  if (comp.extra) {
    headerLeftChildren.push(new Paragraph({
      children: [new TextRun({ text: comp.extra, size: 16, color: '64748B' })]
    }));
  }

  const headerRightChildren = [];
  if (comp.phone) headerRightChildren.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Tel.: ${comp.phone}`, size: 18, color: '334155' })] }));
  if (comp.mobile) headerRightChildren.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Mobil: ${comp.mobile}`, size: 18, color: '334155' })] }));
  if (comp.email) headerRightChildren.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `E-Mail: ${comp.email}`, size: 18, color: '334155' })] }));

  const letterHeadTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({ width: { size: 65, type: WidthType.PERCENTAGE }, borders: { top: noBorder, left: noBorder, right: noBorder, bottom: darkBorder }, children: headerLeftChildren }),
          new TableCell({ width: { size: 35, type: WidthType.PERCENTAGE }, borders: { top: noBorder, left: noBorder, right: noBorder, bottom: darkBorder }, children: headerRightChildren.length ? headerRightChildren : [new Paragraph('')] })
        ]
      })
    ]
  });

  // Titel & Belegdaten
  const titleTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 65, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: [
              new Paragraph({ children: [new TextRun({ text: 'LEISTUNGSNACHWEIS', bold: true, size: 28, color: '0F172A' })], spacing: { before: 140, after: 30 } }),
              new Paragraph({ children: [new TextRun({ text: 'Nachweis über ausgeführte Handwerksleistungen, Arbeitszeiten und Materialverbrauch', size: 17, color: '475569' })] })
            ]
          }),
          new TableCell({
            width: { size: 35, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: [
              new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 140, after: 30 }, children: [new TextRun({ text: `Datum: ${formatGermanDate(report.datum)}`, bold: true, size: 20, color: '0F172A' })] }),
              new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Beleg-Nr.: ${report.id || '-'}`, bold: true, size: 18, color: '334155' })] })
            ]
          })
        ]
      })
    ]
  });

  // Auftragsblock
  const orderTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 55, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            children: [
              new Paragraph({ children: [new TextRun({ text: 'KUNDE / AUFTRAGGEBER', bold: true, size: 15, color: '64748B' })] }),
              new Paragraph({ children: [new TextRun({ text: report.kunde || '-', bold: true, size: 20, color: '0F172A' })], spacing: { before: 30 } })
            ]
          }),
          new TableCell({
            width: { size: 45, type: WidthType.PERCENTAGE },
            borders: cellBorders,
            shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
            children: [
              new Paragraph({ children: [new TextRun({ text: 'PROJEKT / BAUVORHABEN', bold: true, size: 15, color: '64748B' })] }),
              new Paragraph({ children: [new TextRun({ text: report.projekt || '-', size: 19, color: '0F172A' })], spacing: { before: 30 } })
            ]
          })
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            borders: cellBorders,
            children: [
              new Paragraph({ children: [new TextRun({ text: 'EINSATZORT / ADRESSE', bold: true, size: 15, color: '64748B' })] }),
              new Paragraph({ children: [new TextRun({ text: report.adresse || '-', size: 18, color: '1E293B' })], spacing: { before: 20 } })
            ]
          })
        ]
      })
    ]
  });

  // Positionstabelle aufbauen
  const makeHeaderCell = (label, align = AlignmentType.LEFT) => new TableCell({
    borders: cellBorders,
    shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
    verticalAlign: VerticalAlign.CENTER,
    children: [new Paragraph({ alignment: align, children: [new TextRun({ text: label, bold: true, size: 16, color: '1E293B' })] })]
  });

  const posHeaderCells = [makeHeaderCell('Pos.', AlignmentType.CENTER)];
  if (timeMode === 'full') {
    posHeaderCells.push(
      makeHeaderCell('Start', AlignmentType.CENTER),
      makeHeaderCell('Ende', AlignmentType.CENTER),
      makeHeaderCell('Pause', AlignmentType.CENTER),
      makeHeaderCell('Dauer', AlignmentType.RIGHT)
    );
  } else if (timeMode === 'duration_only') {
    posHeaderCells.push(makeHeaderCell('Dauer', AlignmentType.RIGHT));
  }
  posHeaderCells.push(
    makeHeaderCell('Qualifikation'),
    makeHeaderCell('Ausgeführte Tätigkeit'),
    makeHeaderCell('Material / Verbrauch'),
    makeHeaderCell('Sonstiges')
  );
  if (showPrices) {
    posHeaderCells.push(makeHeaderCell('Betrag netto', AlignmentType.RIGHT));
  }

  const posRows = [new TableRow({ tableHeader: true, children: posHeaderCells })];

  const makeTextParagraphs = (text, opts = {}) => {
    const lines = String(text || '-').split('\n');
    return lines.map((line, idx) => new Paragraph({
      alignment: opts.align || AlignmentType.LEFT,
      spacing: { after: idx < lines.length - 1 ? 20 : 0 },
      children: [new TextRun({ text: line || ' ', size: opts.size || 17, bold: !!opts.bold, color: opts.color || '0F172A' })]
    }));
  };

  calc.positionDetails.forEach((pos, idx) => {
    const isPauschale = pos.qualifikation === 'pauschale';
    const durText = isPauschale ? 'Pauschal' : formatMinutesToHHMM(pos.minutes);
    const qualLabel = getQualificationLabel(pos.qualifikation);
    const cells = [
      new TableCell({ borders: cellBorders, children: makeTextParagraphs(String(idx + 1), { align: AlignmentType.CENTER, bold: true }) })
    ];

    if (timeMode === 'full') {
      cells.push(
        new TableCell({ borders: cellBorders, children: makeTextParagraphs(isPauschale ? '-' : (pos.start || '-'), { align: AlignmentType.CENTER }) }),
        new TableCell({ borders: cellBorders, children: makeTextParagraphs(isPauschale ? '-' : (pos.ende || '-'), { align: AlignmentType.CENTER }) }),
        new TableCell({ borders: cellBorders, children: makeTextParagraphs(isPauschale ? '-' : `${Number(pos.pause) || 0} m`, { align: AlignmentType.CENTER }) }),
        new TableCell({ borders: cellBorders, children: makeTextParagraphs(durText, { align: AlignmentType.RIGHT, bold: true }) })
      );
    } else if (timeMode === 'duration_only') {
      cells.push(
        new TableCell({ borders: cellBorders, children: makeTextParagraphs(durText, { align: AlignmentType.RIGHT, bold: true }) })
      );
    }

    cells.push(
      new TableCell({ borders: cellBorders, children: makeTextParagraphs(qualLabel, { size: 16, color: '334155' }) }),
      new TableCell({ borders: cellBorders, children: makeTextParagraphs(pos.taetigkeit || '-') }),
      new TableCell({ borders: cellBorders, children: makeTextParagraphs(pos.material || '-') }),
      new TableCell({ borders: cellBorders, children: makeTextParagraphs(pos.sonstiges || '-') })
    );

    if (showPrices) {
      cells.push(
        new TableCell({ borders: cellBorders, children: makeTextParagraphs(`${formatCurrency(pos.lineNet)} €`, { align: AlignmentType.RIGHT, bold: true }) })
      );
    }

    posRows.push(new TableRow({ children: cells }));
  });

  const positionsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: posRows
  });

  // Summen- & Kalkulationsblock
  const summaryChildren = [];
  if (timeMode !== 'none') {
    summaryChildren.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({ text: `Gesamt-Arbeitszeit${round15 ? ' (15-Min.-Rundung)' : ''}: `, bold: true, size: 19, color: '1E293B' }),
        new TextRun({ text: `${formatMinutesToHHMM(calc.totalMinutes)} Std. (${formatMinutesToDecimal(calc.totalMinutes)} h)`, bold: true, size: 20, color: '1D4ED8' })
      ]
    }));
  }

  if (showPrices) {
    summaryChildren.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 40, after: 20 },
        children: [new TextRun({ text: `Arbeitslohn netto: ${formatCurrency(calc.laborNet)} €  |  Anfahrt: ${formatCurrency(calc.travelNet)} €  |  Materialkosten: ${formatCurrency(calc.materialNet)} €`, size: 17, color: '334155' })]
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 20 },
        children: [new TextRun({ text: `Summe Netto: ${formatCurrency(calc.totalNet)} €  |  zzgl. ${calc.vatRate} % MwSt.: ${formatCurrency(calc.vatAmount)} €`, size: 18, bold: true, color: '0F172A' })]
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 80 },
        children: [new TextRun({ text: `Gesamtbetrag (brutto): ${formatCurrency(calc.totalGross)} €`, size: 22, bold: true, color: '047857' })]
      })
    );
  }

  // Unterschriftenblock
  const makeSigCell = async (dataUrl, placeText, labelText) => {
    const cellChildren = [
      new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: placeText || `${comp.city ? comp.city.replace(/^D\s*-\s*\d+\s*/, '') : 'Ort'}, ${formatGermanDate(report.datum)}`, size: 17, color: '334155' })]
      })
    ];
    const sigBytes = dataUrlToUint8Array(dataUrl);
    if (sigBytes) {
      const dims = await getImageDimensions(dataUrl);
      const ratio = dims.width / Math.max(1, dims.height);
      cellChildren.push(new Paragraph({
        spacing: { after: 40 },
        children: [new ImageRun({ data: sigBytes, transformation: { width: Math.min(180, Math.round(48 * ratio)), height: 48 } })]
      }));
    } else {
      cellChildren.push(new Paragraph({ spacing: { before: 340, after: 40 }, children: [new TextRun({ text: ' ', size: 18 })] }));
    }
    cellChildren.push(new Paragraph({
      border: { top: { style: BorderStyle.SINGLE, size: 6, color: '64748B' } },
      spacing: { before: 40 },
      children: [new TextRun({ text: labelText, size: 16, bold: true, color: '334155' })]
    }));
    return new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: noBorders, children: cellChildren });
  };

  const sigLeftCell = await makeSigCell(
    report.signatureContractor,
    report.signaturePlaceContractor,
    `Ort, Datum / Unterschrift Auftragnehmer (${comp.name || 'Schreinerei Edwin Felten'})`
  );
  const sigRightCell = await makeSigCell(
    report.signatureCustomer,
    report.signaturePlaceCustomer,
    'Ort, Datum / Unterschrift Auftraggeber (Kunde)'
  );

  const signaturesTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ children: [sigLeftCell, sigRightCell] })]
  });

  const docChildren = [
    letterHeadTable,
    titleTable,
    new Paragraph({ spacing: { after: 80 }, children: [] }),
    orderTable,
    new Paragraph({ spacing: { after: 100 }, children: [] }),
    positionsTable,
    ...summaryChildren,
    new Paragraph({
      spacing: { before: 140, after: 80 },
      children: [new TextRun({ text: 'Die fachgerechte Ausführung der aufgeführten Handwerksleistungen sowie der angegebene Zeit- und Materialaufwand werden hiermit bestätigt.', size: 16, color: '475569' })]
    }),
    signaturesTable
  ];

  // Optionale Foto-Dokumentation (2er-Raster)
  const validPhotos = (report.photos || []).filter((p) => p && p.dataUrl);
  if (validPhotos.length > 0) {
    docChildren.push(
      new Paragraph({
        pageBreakBefore: true,
        spacing: { after: 80 },
        children: [new TextRun({ text: `FOTO-DOKUMENTATION – Beleg ${report.id || '-'} (${formatGermanDate(report.datum)})`, bold: true, size: 22, color: '0F172A' })]
      })
    );

    const photoRows = [];
    for (let i = 0; i < validPhotos.length; i += 2) {
      const pair = [validPhotos[i], validPhotos[i + 1] || null];
      const rowCells = [];

      for (const p of pair) {
        if (!p) {
          rowCells.push(new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: noBorders, children: [new Paragraph('')] }));
          continue;
        }
        const imgBytes = dataUrlToUint8Array(p.dataUrl);
        const cellInner = [];
        if (imgBytes) {
          const rawDims = await getImageDimensions(p.dataUrl);
          const ratio = rawDims.width / Math.max(1, rawDims.height);
          const targetW = 245;
          const targetH = Math.min(220, Math.max(110, Math.round(targetW / Math.max(0.4, ratio))));
          cellInner.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 50 },
            children: [new ImageRun({ data: imgBytes, transformation: { width: targetW, height: targetH } })]
          }));
        }
        const tagPrefix = p.tag ? `[${p.tag}] ` : '';
        const captionText = `${tagPrefix}${p.caption || `Foto #${i + 1}`}`;
        cellInner.push(new Paragraph({
          children: [new TextRun({ text: captionText, size: 16, bold: !!p.tag, color: '1E293B' })]
        }));
        rowCells.push(new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          borders: cellBorders,
          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
          children: cellInner
        }));
      }
      photoRows.push(new TableRow({ children: rowCells }));
    }

    docChildren.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: photoRows
    }));
  }

  const doc = new Document({
    sections: [{
      properties: {
        page: {
          margin: { top: 680, right: 680, bottom: 680, left: 680 }
        }
      },
      children: docChildren
    }]
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `${getReportFileBaseName(report)}.docx`);
  showToast('Word-Dokument (.docx) wurde heruntergeladen.', 'success');
}

/* ==========================================================================
   2. EXCEL-EXPORT (.xlsx)
   ========================================================================== */
async function exportToExcel(reportData = null, overrideOptions = {}) {
  if (typeof window.ExcelJS === 'undefined') {
    showToast('Excel-Bibliothek (ExcelJS) wird noch geladen – bitte kurz warten.', 'warning');
    return;
  }

  const report = reportData ? normalizeReport(reportData) : getCurrentReportData();
  const { showPrices } = getEffectiveExportOptions(overrideOptions);
  const comp = loadCompanyProfile();
  const calc = calculateReportFinancials(report);

  const wb = new window.ExcelJS.Workbook();
  wb.creator = comp.name || 'Schreinerei Edwin Felten';
  wb.created = new Date();

  const ws = wb.addWorksheet('Leistungsnachweis', {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });

  ws.columns = [
    { key: 'pos', width: 7 },
    { key: 'start', width: 10 },
    { key: 'ende', width: 10 },
    { key: 'pause', width: 11 },
    { key: 'dauer', width: 12 },
    { key: 'qual', width: 18 },
    { key: 'taetigkeit', width: 36 },
    { key: 'material', width: 28 },
    { key: 'sonstiges', width: 22 },
    ...(showPrices ? [{ key: 'betrag', width: 15 }] : [])
  ];

  const maxColLetter = showPrices ? 'J' : 'I';

  // Briefkopf
  ws.mergeCells(`A1:${maxColLetter}1`);
  ws.getCell('A1').value = comp.name || 'Schreinerei Edwin Felten';
  ws.getCell('A1').font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF0F172A' } };

  ws.mergeCells(`A2:${maxColLetter}2`);
  ws.getCell('A2').value = [comp.street, comp.city, comp.phone ? `Tel.: ${comp.phone}` : '', comp.email].filter(Boolean).join(' • ');
  ws.getCell('A2').font = { name: 'Calibri', size: 10, color: { argb: 'FF475569' } };

  ws.mergeCells(`A4:${maxColLetter}4`);
  ws.getCell('A4').value = `LEISTUNGSNACHWEIS – Beleg-Nr. ${report.id || '-'} vom ${formatGermanDate(report.datum)}`;
  ws.getCell('A4').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF1D4ED8' } };

  ws.getCell('A6').value = 'Kunde / Auftraggeber:';
  ws.getCell('A6').font = { bold: true };
  ws.mergeCells(`B6:E6`);
  ws.getCell('B6').value = report.kunde || '-';

  ws.getCell('F6').value = 'Projekt:';
  ws.getCell('F6').font = { bold: true };
  ws.mergeCells(`G6:${maxColLetter}6`);
  ws.getCell('G6').value = report.projekt || '-';

  ws.getCell('A7').value = 'Einsatzort / Adresse:';
  ws.getCell('A7').font = { bold: true };
  ws.mergeCells(`B7:${maxColLetter}7`);
  ws.getCell('B7').value = report.adresse || '-';

  const headerRowIdx = 9;
  const headers = ['Pos.', 'Start', 'Ende', 'Pause (Min.)', 'Dauer (HH:MM)', 'Qualifikation', 'Tätigkeit', 'Material', 'Sonstiges'];
  if (showPrices) headers.push('Netto (€)');

  const headerRow = ws.getRow(headerRowIdx);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });

  let currentRow = headerRowIdx + 1;
  calc.positionDetails.forEach((pos, idx) => {
    const isPauschale = pos.qualifikation === 'pauschale';
    const rowVals = [
      idx + 1,
      isPauschale ? '-' : (pos.start || '-'),
      isPauschale ? '-' : (pos.ende || '-'),
      isPauschale ? '-' : (Number(pos.pause) || 0),
      isPauschale ? 'Pauschal' : formatMinutesToHHMM(pos.minutes),
      getQualificationLabel(pos.qualifikation),
      pos.taetigkeit || '',
      pos.material || '',
      pos.sonstiges || ''
    ];
    if (showPrices) rowVals.push(Number(pos.lineNet.toFixed(2)));

    const r = ws.getRow(currentRow);
    r.values = rowVals;
    const lineCount = Math.max(
      1,
      String(pos.taetigkeit || '').split('\n').length,
      String(pos.material || '').split('\n').length
    );
    r.height = Math.max(22, lineCount * 16);

    r.eachCell((cell, colNum) => {
      cell.alignment = {
        vertical: 'top',
        horizontal: colNum <= 5 ? 'center' : (showPrices && colNum === 10 ? 'right' : 'left'),
        wrapText: true
      };
      if (showPrices && colNum === 10) {
        cell.numFmt = '#,##0.00 "€"';
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      };
    });
    currentRow++;
  });

  currentRow += 1;
  ws.getCell(`D${currentRow}`).value = 'Gesamt-Arbeitszeit:';
  ws.getCell(`D${currentRow}`).font = { bold: true };
  ws.getCell(`E${currentRow}`).value = `${formatMinutesToHHMM(calc.totalMinutes)} Std. (${formatMinutesToDecimal(calc.totalMinutes)} h)`;
  ws.getCell(`E${currentRow}`).font = { bold: true, color: { argb: 'FF1D4ED8' } };

  if (showPrices) {
    currentRow += 1;
    ws.getCell(`I${currentRow}`).value = 'Arbeitslohn netto:';
    ws.getCell(`J${currentRow}`).value = Number(calc.laborNet.toFixed(2));
    ws.getCell(`J${currentRow}`).numFmt = '#,##0.00 "€"';

    currentRow += 1;
    ws.getCell(`I${currentRow}`).value = 'Anfahrt netto:';
    ws.getCell(`J${currentRow}`).value = Number(calc.travelNet.toFixed(2));
    ws.getCell(`J${currentRow}`).numFmt = '#,##0.00 "€"';

    currentRow += 1;
    ws.getCell(`I${currentRow}`).value = 'Materialkosten netto:';
    ws.getCell(`J${currentRow}`).value = Number(calc.materialNet.toFixed(2));
    ws.getCell(`J${currentRow}`).numFmt = '#,##0.00 "€"';

    currentRow += 1;
    ws.getCell(`I${currentRow}`).value = 'Summe Netto:';
    ws.getCell(`I${currentRow}`).font = { bold: true };
    ws.getCell(`J${currentRow}`).value = Number(calc.totalNet.toFixed(2));
    ws.getCell(`J${currentRow}`).font = { bold: true };
    ws.getCell(`J${currentRow}`).numFmt = '#,##0.00 "€"';

    currentRow += 1;
    ws.getCell(`I${currentRow}`).value = `zzgl. ${calc.vatRate} % MwSt.:`;
    ws.getCell(`J${currentRow}`).value = Number(calc.vatAmount.toFixed(2));
    ws.getCell(`J${currentRow}`).numFmt = '#,##0.00 "€"';

    currentRow += 1;
    ws.getCell(`I${currentRow}`).value = 'Gesamtbetrag (brutto):';
    ws.getCell(`I${currentRow}`).font = { bold: true, color: { argb: 'FF047857' } };
    ws.getCell(`J${currentRow}`).value = Number(calc.totalGross.toFixed(2));
    ws.getCell(`J${currentRow}`).font = { bold: true, color: { argb: 'FF047857' } };
    ws.getCell(`J${currentRow}`).numFmt = '#,##0.00 "€"';
  }

  // Zweites Tabellenblatt für Fotos, falls vorhanden
  const validPhotos = (report.photos || []).filter((p) => p && p.dataUrl);
  if (validPhotos.length > 0) {
    const wsPhotos = wb.addWorksheet('Foto-Dokumentation');
    wsPhotos.columns = [
      { key: 'nr', width: 8 },
      { key: 'tag', width: 16 },
      { key: 'caption', width: 42 },
      { key: 'image', width: 46 }
    ];
    wsPhotos.getRow(1).values = ['Nr.', 'Kategorie', 'Beschreibung', 'Aufnahme'];
    wsPhotos.getRow(1).font = { bold: true };

    for (let i = 0; i < validPhotos.length; i++) {
      const p = validPhotos[i];
      const rowNum = i + 2;
      const r = wsPhotos.getRow(rowNum);
      r.values = [i + 1, p.tag || '-', p.caption || '', ''];
      r.height = 165;
      r.alignment = { vertical: 'top', wrapText: true };

      const imgId = wb.addImage({
        base64: p.dataUrl,
        extension: getImageFormatFromDataUrl(p.dataUrl)
      });
      wsPhotos.addImage(imgId, {
        tl: { col: 3.1, row: rowNum - 0.9 },
        ext: { width: 280, height: 205 }
      });
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  triggerBlobDownload(blob, `${getReportFileBaseName(report)}.xlsx`);
  showToast('Excel-Arbeitsmappe (.xlsx) wurde heruntergeladen.', 'success');
}

/* ==========================================================================
   3. CSV-EXPORT (.csv)
   ========================================================================== */
function exportToCsv(reportData = null) {
  const report = reportData ? normalizeReport(reportData) : getCurrentReportData();
  const calc = calculateReportFinancials(report);
  const esc = (val) => `"${String(val ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;

  const header = [
    'Beleg-Nr.', 'Datum', 'Kunde', 'Projekt', 'Adresse',
    'Pos.', 'Start', 'Ende', 'Pause_Min', 'Dauer_HHMM', 'Dauer_Dezimal',
    'Qualifikation', 'Taetigkeit', 'Material', 'Sonstiges', 'Betrag_Netto_EUR'
  ];

  const lines = [header.map(esc).join(';')];
  calc.positionDetails.forEach((pos, idx) => {
    const isPauschale = pos.qualifikation === 'pauschale';
    lines.push([
      report.id || '',
      formatGermanDate(report.datum),
      report.kunde || '',
      report.projekt || '',
      report.adresse || '',
      idx + 1,
      isPauschale ? '' : (pos.start || ''),
      isPauschale ? '' : (pos.ende || ''),
      isPauschale ? 0 : (Number(pos.pause) || 0),
      isPauschale ? 'Pauschal' : formatMinutesToHHMM(pos.minutes),
      isPauschale ? '0,00' : formatMinutesToDecimal(pos.minutes),
      getQualificationLabel(pos.qualifikation),
      pos.taetigkeit || '',
      pos.material || '',
      pos.sonstiges || '',
      formatCurrency(pos.lineNet)
    ].map(esc).join(';'));
  });

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${getReportFileBaseName(report)}.csv`);
  showToast('CSV-Datei wurde heruntergeladen.', 'success');
}

/* ==========================================================================
   4. ZENTRALES AUSGABE-, EXPORT- & TEILEN-CENTER (MODAL)
   ========================================================================== */
function buildShareSummaryText(report) {
  const comp = loadCompanyProfile();
  const calc = calculateReportFinancials(report);
  const showPrices = typeof getShowPrices === 'function' ? getShowPrices() : false;

  const lines = [
    `LEISTUNGSNACHWEIS ${report.id || ''} (${formatGermanDate(report.datum)})`,
    `${comp.name || 'Schreinerei Edwin Felten'}`,
    `----------------------------------------`,
    `Kunde: ${report.kunde || '-'}`,
    report.projekt ? `Projekt: ${report.projekt}` : null,
    report.adresse ? `Einsatzort: ${report.adresse}` : null,
    ``,
    `Ausgeführte Positionen:`
  ].filter((l) => l !== null);

  calc.positionDetails.forEach((pos, idx) => {
    const dur = pos.qualifikation === 'pauschale' ? 'Pauschal' : `${formatMinutesToHHMM(pos.minutes)} Std.`;
    lines.push(`${idx + 1}. [${dur} | ${getQualificationLabel(pos.qualifikation)}] ${pos.taetigkeit || '-'}`);
    if (pos.material) lines.push(`   Material: ${pos.material}`);
  });

  lines.push(``);
  lines.push(`Gesamt-Arbeitszeit: ${formatMinutesToHHMM(calc.totalMinutes)} Std. (${formatMinutesToDecimal(calc.totalMinutes)} h)`);

  if (showPrices) {
    lines.push(`Summe Netto: ${formatCurrency(calc.totalNet)} € | Gesamt Brutto: ${formatCurrency(calc.totalGross)} €`);
  }

  const sigCount = (report.signatureContractor ? 1 : 0) + (report.signatureCustomer ? 1 : 0);
  lines.push(`Unterschriften: ${sigCount}/2 | Fotos: ${(report.photos || []).length}`);

  return lines.join('\n');
}

function updateHubTimeModeButtons() {
  document.querySelectorAll('.hub-time-btn').forEach((btn) => {
    const mode = btn.getAttribute('data-hub-time-mode');
    const isActive = mode === hubTimeMode;
    btn.className = isActive
      ? 'hub-time-btn flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-soft border-brand-600 bg-brand-50 text-brand-900 shadow-2xs'
      : 'hub-time-btn flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-soft border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
  });
}

function renderOutputHubChecklist(report) {
  const grid = document.getElementById('hub-checklist-grid');
  if (!grid) return;

  const hasCustomer = Boolean((report.kunde || '').trim());
  const hasPositions = (report.positions || []).some((p) => (p.taetigkeit || '').trim());
  const hasCustomerSig = Boolean(report.signatureCustomer);
  const photoCount = (report.photos || []).length;

  const items = [
    { ok: hasCustomer, label: hasCustomer ? 'Kunde erfasst' : 'Kunde fehlt' },
    { ok: hasPositions, label: hasPositions ? `${report.positions.length} Position(en)` : 'Keine Tätigkeit' },
    { ok: hasCustomerSig, label: hasCustomerSig ? 'Kunden-Signatur' : 'Ohne Kunden-Sign.' },
    { ok: photoCount > 0, label: photoCount > 0 ? `${photoCount} Foto(s)` : 'Keine Fotos', neutral: photoCount === 0 }
  ];

  grid.innerHTML = items.map((item) => {
    const cls = item.ok
      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
      : (item.neutral ? 'bg-slate-100 border-slate-200 text-slate-600' : 'bg-amber-50 border-amber-200 text-amber-800');
    const dot = item.ok ? 'bg-emerald-500' : (item.neutral ? 'bg-slate-400' : 'bg-amber-500');
    return `
      <div class="px-2.5 py-2 rounded-lg border ${cls} flex items-center gap-2 font-semibold">
        <span class="w-2 h-2 rounded-full ${dot} shrink-0"></span>
        <span class="truncate">${item.label}</span>
      </div>
    `;
  }).join('');
}

function openOutputHubModal(overrideReport = null, options = {}) {
  const modal = document.getElementById('output-hub-modal');
  if (!modal) return;

  const report = overrideReport ? normalizeReport(overrideReport) : getCurrentReportData();
  const calc = calculateReportFinancials(report);

  const badge = document.getElementById('hub-doc-badge');
  const subtitle = document.getElementById('hub-doc-subtitle');
  const totalSummary = document.getElementById('hub-total-summary');
  const priceCheckbox = document.getElementById('hub-toggle-prices');
  const previewText = document.getElementById('share-preview-text');
  const previewBox = document.getElementById('hub-share-preview-box');
  const attachBox = document.getElementById('share-attachments-box');
  const attachLabel = document.getElementById('share-attachments-label');

  if (badge) badge.textContent = report.id || '-';
  if (subtitle) subtitle.textContent = `${report.kunde || 'Ohne Kunde'} • ${formatGermanDate(report.datum)}`;
  if (totalSummary) {
    totalSummary.textContent = `${formatMinutesToHHMM(calc.totalMinutes)} Std. (${formatMinutesToDecimal(calc.totalMinutes)} h)`;
  }

  if (priceCheckbox) {
    priceCheckbox.checked = typeof getShowPrices === 'function' ? getShowPrices() : false;
  }

  updateHubTimeModeButtons();
  renderOutputHubChecklist(report);

  if (previewText) previewText.value = buildShareSummaryText(report);
  if (previewBox && options.focusShare) {
    previewBox.classList.remove('hidden');
  }

  const photoCount = (report.photos || []).length;
  if (attachBox) {
    if (photoCount > 0) {
      attachBox.classList.remove('hidden');
      if (attachLabel) attachLabel.textContent = `${photoCount} Foto(s) als Einzelbilder herunterladen:`;
    } else {
      attachBox.classList.add('hidden');
    }
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  if (window.lucide) lucide.createIcons();
}

function closeOutputHubModal() {
  const modal = document.getElementById('output-hub-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function shareReport(overrideReport = null) {
  openOutputHubModal(overrideReport, { focusShare: true });
}

function downloadAllReportPhotosAsJpg(reportData = null) {
  const report = reportData ? normalizeReport(reportData) : getCurrentReportData();
  const photos = (report.photos || []).filter((p) => p && p.dataUrl);
  if (photos.length === 0) {
    showToast('Keine Fotos zum Herunterladen vorhanden.', 'info');
    return;
  }
  const base = getReportFileBaseName(report);
  photos.forEach((p, idx) => {
    const bytes = dataUrlToUint8Array(p.dataUrl);
    if (!bytes) return;
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    setTimeout(() => {
      triggerBlobDownload(blob, `${base}_Foto_${idx + 1}.jpg`);
    }, idx * 250);
  });
  showToast(`${photos.length} Foto(s) werden heruntergeladen.`, 'success');
}

function initOutputHubListeners() {
  const modal = document.getElementById('output-hub-modal');
  const closeBtn = document.getElementById('close-output-hub-btn');
  const cancelBtn = document.getElementById('cancel-output-hub-btn');

  if (closeBtn) closeBtn.addEventListener('click', closeOutputHubModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeOutputHubModal);
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeOutputHubModal();
    });
  }

  document.querySelectorAll('.hub-time-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      hubTimeMode = btn.getAttribute('data-hub-time-mode') || 'full';
      updateHubTimeModeButtons();
    });
  });

  const hubPriceToggle = document.getElementById('hub-toggle-prices');
  if (hubPriceToggle) {
    hubPriceToggle.addEventListener('change', () => {
      if (typeof setShowPrices === 'function') setShowPrices(hubPriceToggle.checked);
      const mainToggle = document.getElementById('toggle-show-prices');
      if (mainToggle) mainToggle.checked = hubPriceToggle.checked;
      if (typeof updateTotals === 'function') updateTotals();
      const previewText = document.getElementById('share-preview-text');
      if (previewText) previewText.value = buildShareSummaryText(getCurrentReportData());
    });
  }

  const togglePreviewBtn = document.getElementById('hub-toggle-preview-btn');
  if (togglePreviewBtn) {
    togglePreviewBtn.addEventListener('click', () => {
      const box = document.getElementById('hub-share-preview-box');
      if (box) box.classList.toggle('hidden');
    });
  }

  document.getElementById('hub-btn-word')?.addEventListener('click', () => exportToWord(null, { timeMode: hubTimeMode }));
  document.getElementById('hub-btn-excel')?.addEventListener('click', () => exportToExcel(null, { timeMode: hubTimeMode }));
  document.getElementById('hub-btn-csv')?.addEventListener('click', () => exportToCsv(null));
  document.getElementById('hub-btn-print')?.addEventListener('click', () => {
    closeOutputHubModal();
    setTimeout(() => window.print(), 150);
  });

  document.getElementById('btn-share-download-photos')?.addEventListener('click', () => downloadAllReportPhotosAsJpg());

  document.getElementById('btn-share-copy')?.addEventListener('click', async () => {
    const text = buildShareSummaryText(getCurrentReportData());
    try {
      await navigator.clipboard.writeText(text);
      showToast('Nachweis-Text in die Zwischenablage kopiert.', 'success');
    } catch {
      const ta = document.getElementById('share-preview-text');
      if (ta) {
        document.getElementById('hub-share-preview-box')?.classList.remove('hidden');
        ta.select();
        document.execCommand('copy');
        showToast('Text kopiert.', 'success');
      }
    }
  });

  document.getElementById('btn-share-whatsapp')?.addEventListener('click', () => {
    const text = buildShareSummaryText(getCurrentReportData());
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  });

  document.getElementById('btn-share-mail')?.addEventListener('click', () => {
    const report = getCurrentReportData();
    const subject = `Leistungsnachweis ${report.id || ''} – ${report.kunde || 'Kunde'} (${formatGermanDate(report.datum)})`;
    const body = buildShareSummaryText(report);
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });

  document.getElementById('hub-btn-native-share')?.addEventListener('click', async () => {
    const report = getCurrentReportData();
    const text = buildShareSummaryText(report);
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Leistungsnachweis ${report.id || ''}`,
          text
        });
      } catch (err) {
        if (err && err.name !== 'AbortError') {
          showToast('Teilen abgebrochen oder nicht unterstützt.', 'info');
        }
      }
    } else {
      showToast('System-Teilen wird von diesem Browser nicht unterstützt – nutze WhatsApp, E-Mail oder Text kopieren.', 'info');
    }
  });
}