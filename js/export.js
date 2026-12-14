'use strict';

// =========================================================================
// AUSGABE-CENTER: WORD (.DOCX), EXCEL (.XLSX), CSV & TEILEN
// =========================================================================

// Hilfsfunktion: Lädt fehlende Cloud-Fotos vor einem Export automatisch nach
async function ensureReportPhotosLoadedForExport() {
  const localPhotos = Array.isArray(currentReport.fotos) ? currentReport.fotos : [];
  const cloudCount = Number(currentReport.cloudPhotoCount || 0);
  if (localPhotos.length === 0 && cloudCount > 0 && window.StundenzettelCloud?.fetchReportPhotos && currentReport.id) {
    try {
      const fetched = await window.StundenzettelCloud.fetchReportPhotos(currentReport.id);
      if (Array.isArray(fetched) && fetched.length > 0) {
        currentReport.fotos = fetched;
        if (typeof renderPhotoGrid === 'function') renderPhotoGrid();
      }
    } catch (e) {
      console.warn('Cloud-Fotos konnten für Export nicht nachgeladen werden:', e);
    }
  }
  return Array.isArray(currentReport.fotos) ? currentReport.fotos : [];
}

// Hilfsfunktion: Berechnet benötigte Zeilenanzahl bei Textumbruch in Excel
function calcExcelWrappedLines(txt, colWidth) {
  const usable = Math.max(8, colWidth - 3);
  return String(txt || '').split(/\r?\n/).reduce((sum, seg) => {
    return sum + Math.max(1, Math.ceil(seg.length / usable));
  }, 0);
}

// =========================================================================
// ECHTER WORD-EXPORT (.DOCX) INKL. BRIEFKOPF, TABELLE, UNTERSCHRIFTEN & FOTOS
// =========================================================================
async function renderSvgStringToPngDataUrl(svgString, sizePx = 128) {
  return new Promise((resolve) => {
    try {
      const svgWithSize = svgString.replace('<svg ', `<svg width="${sizePx}" height="${sizePx}" `);
      const blob = new Blob([svgWithSize], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = sizePx;
        canvas.height = sizePx;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, sizePx, sizePx);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve('');
      };
      img.src = url;
    } catch (e) {
      resolve('');
    }
  });
}

async function createWordBufferAndFilename(timeMode = uiPrefs.wordTimeMode || 'full') {
  if (typeof window.docx === 'undefined') return null;

  const photos = await ensureReportPhotosLoadedForExport();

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
    ShadingType,
    ImageRun,
    VerticalAlign,
    PageBreak,
    Footer,
    PageNumber,
    NumberFormat
  } = window.docx;

  const germanDate = formatDateGerman(currentReport.datum);
  const comp = masterData.company || DEFAULT_COMPANY_DATA;
  const sigs = currentReport.signatures || {};

  // Moderne Farbpalette (Slate & Deep Royal Blue + Warm Amber Akzent)
  const PALETTE = {
    primary: '1E3A8A',
    primaryMid: '1D4ED8',
    primarySoft: 'EFF6FF',
    primaryTint: 'DBEAFE',
    dark: '0F172A',
    text: '1E293B',
    muted: '64748B',
    subtle: '94A3B8',
    border: 'CBD5E1',
    borderLight: 'E2E8F0',
    surface: 'F8FAFC',
    emeraldDark: '065F46',
    emeraldSoft: 'ECFDF5',
    emeraldMid: '059669',
    amber: 'B45309'
  };

  const noBorderSide = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = {
    top: noBorderSide,
    bottom: noBorderSide,
    left: noBorderSide,
    right: noBorderSide,
    insideHorizontal: noBorderSide,
    insideVertical: noBorderSide
  };

  const lightGridBorder = { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight };
  const modernTableBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: PALETTE.primary },
    bottom: { style: BorderStyle.SINGLE, size: 8, color: PALETTE.primary },
    left: noBorderSide,
    right: noBorderSide,
    insideHorizontal: lightGridBorder,
    insideVertical: { style: BorderStyle.SINGLE, size: 3, color: 'F1F5F9' }
  };

  const cardBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight },
    left: { style: BorderStyle.SINGLE, size: 18, color: PALETTE.primaryMid },
    right: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 3, color: 'F1F5F9' },
    insideVertical: noBorderSide
  };

  // DIN-A4 Nutzbreite in DXA: 11906 - 680 (links) - 680 (rechts) = 10546 DXA
  const PAGE_CONTENT_DXA = 10546;
  const pctToDxa = (pct) => Math.round((PAGE_CONTENT_DXA * pct) / 100);
  const isValidImageDataUrl = (url) =>
    typeof url === 'string' &&
    /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\r\n]+$/.test(url.trim()) &&
    url.split(',')[1].length > 20;

  const makeTextLines = (rawText, opts = {}) => {
    const lines = String(rawText ?? '').split(/\r?\n/);
    return lines.map((line, i) => new Paragraph({
      keepLines: true,
      keepNext: Boolean(opts.keepNext),
      spacing: {
        before: i === 0 ? (opts.spaceBefore || 0) : 0,
        after: i < lines.length - 1 ? 45 : (opts.spaceAfter || 0),
        line: opts.lineSpacing || 260
      },
      alignment: opts.alignment || AlignmentType.LEFT,
      children: [
        new TextRun({
          text: line,
          bold: Boolean(opts.bold),
          italics: Boolean(opts.italics),
          size: opts.size || 19,
          color: opts.color || PALETTE.text,
          font: 'Segoe UI'
        })
      ]
    }));
  };

  // 1. Moderner Briefkopf (Logo + Firmendaten links, Kontaktblock rechts, Akzentlinie)
  let logoDataUrlToUse = comp.logoDataUrl && comp.logoDataUrl.includes(',') ? comp.logoDataUrl : '';
  if (!logoDataUrlToUse) {
    logoDataUrlToUse = await renderSvgStringToPngDataUrl(DEFAULT_CARPENTRY_SVG, 128);
  }

  const logoCellChildren = [];
  if (logoDataUrlToUse) {
    try {
      const logoDims = await getImageDimensionsFromDataUrl(logoDataUrlToUse);
      const maxLogoH = 44;
      const scale = maxLogoH / (logoDims.height || 100);
      logoCellChildren.push(new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            data: dataUrlToUint8Array(logoDataUrlToUse),
            transformation: {
              width: Math.max(28, Math.round((logoDims.width || 100) * scale)),
              height: maxLogoH
            }
          })
        ]
      }));
    } catch (e) {}
  }
  if (logoCellChildren.length === 0) {
    logoCellChildren.push(new Paragraph({ children: [] }));
  }

  const companyInfoChildren = [
    new Paragraph({
      spacing: { before: 0, after: 25 },
      children: [new TextRun({ text: comp.name || DEFAULT_COMPANY_DATA.name, bold: true, size: 25, color: PALETTE.primary, font: 'Segoe UI' })]
    }),
    new Paragraph({
      spacing: { before: 0, after: comp.extra ? 20 : 0 },
      children: [new TextRun({ text: [comp.street, comp.city].filter(Boolean).join(' • '), size: 17, color: PALETTE.muted, font: 'Segoe UI' })]
    })
  ];
  if (comp.extra) {
    companyInfoChildren.push(new Paragraph({
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: comp.extra, size: 15, color: PALETTE.subtle, font: 'Segoe UI' })]
    }));
  }

  const rightHeaderChildren = [];
  if (comp.phone) {
    rightHeaderChildren.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [
        new TextRun({ text: 'Tel. ', size: 16, bold: true, color: PALETTE.subtle, font: 'Segoe UI' }),
        new TextRun({ text: comp.phone, size: 17, color: PALETTE.text, font: 'Segoe UI' })
      ]
    }));
  }
  if (comp.mobile) {
    rightHeaderChildren.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 20 },
      children: [
        new TextRun({ text: 'Mobil ', size: 16, bold: true, color: PALETTE.subtle, font: 'Segoe UI' }),
        new TextRun({ text: comp.mobile, size: 17, color: PALETTE.text, font: 'Segoe UI' })
      ]
    }));
  }
  if (comp.email) {
    rightHeaderChildren.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 0 },
      children: [
        new TextRun({ text: comp.email, size: 17, color: PALETTE.primaryMid, font: 'Segoe UI' })
      ]
    }));
  }
  if (rightHeaderChildren.length === 0) {
    rightHeaderChildren.push(new Paragraph({ children: [] }));
  }

  const lhCols = [pctToDxa(11), pctToDxa(51), PAGE_CONTENT_DXA - pctToDxa(11) - pctToDxa(51)];
  const letterheadTable = new Table({
    width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
    columnWidths: lhCols,
    borders: {
      top: noBorderSide,
      left: noBorderSide,
      right: noBorderSide,
      insideHorizontal: noBorderSide,
      insideVertical: noBorderSide,
      bottom: { style: BorderStyle.SINGLE, size: 14, color: PALETTE.primary }
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: lhCols[0], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            margins: { bottom: 130, right: 60 },
            children: logoCellChildren
          }),
          new TableCell({
            width: { size: lhCols[1], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            margins: { bottom: 130, left: 40, right: 80 },
            children: companyInfoChildren
          }),
          new TableCell({
            width: { size: lhCols[2], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            margins: { bottom: 130 },
            children: rightHeaderChildren
          })
        ]
      })
    ]
  });

  // 2. Dokumenttitel-Banner mit Beleg-Badge rechts
  const titleCols = [pctToDxa(65), PAGE_CONTENT_DXA - pctToDxa(65)];
  const titleTable = new Table({
    width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
    columnWidths: titleCols,
    borders: noBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: titleCols[0], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 180, bottom: 130 },
            children: [
              new Paragraph({
                spacing: { after: 30 },
                children: [new TextRun({ text: 'LEISTUNGSNACHWEIS', bold: true, size: 32, color: PALETTE.dark, font: 'Segoe UI' })]
              }),
              new Paragraph({
                spacing: { after: 0 },
                children: [new TextRun({ text: 'Nachweis über ausgeführte Handwerksleistungen, Arbeitszeiten & Material', size: 17, color: PALETTE.muted, font: 'Segoe UI' })]
              })
            ]
          }),
          new TableCell({
            width: { size: titleCols[1], type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: PALETTE.primarySoft },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.primaryTint },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.primaryTint },
              left: { style: BorderStyle.SINGLE, size: 14, color: PALETTE.primaryMid },
              right: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.primaryTint }
            },
            margins: { top: 100, bottom: 100, left: 130, right: 130 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 25 },
                children: [
                  new TextRun({ text: 'BELEG-NR. ', bold: true, size: 15, color: PALETTE.muted, font: 'Segoe UI' }),
                  new TextRun({ text: currentReport.id || '-', bold: true, size: 20, color: PALETTE.primary, font: 'Segoe UI' })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 0 },
                children: [
                  new TextRun({ text: 'DATUM ', bold: true, size: 15, color: PALETTE.muted, font: 'Segoe UI' }),
                  new TextRun({ text: germanDate, bold: true, size: 19, color: PALETTE.dark, font: 'Segoe UI' })
                ]
              })
            ]
          })
        ]
      })
    ]
  });

  // 3. Auftragsinformationen-Karte (2-spaltig für Kunde & Projekt, volle Breite für Einsatzort)
  const metaCols = [pctToDxa(50), PAGE_CONTENT_DXA - pctToDxa(50)];
  const metaTable = new Table({
    width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
    columnWidths: metaCols,
    borders: cardBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: metaCols[0], type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: PALETTE.surface },
            margins: { top: 85, bottom: 85, left: 130, right: 110 },
            children: [
              new Paragraph({
                spacing: { after: 25 },
                children: [new TextRun({ text: 'KUNDE / AUFTRAGGEBER', bold: true, size: 14, color: PALETTE.muted, font: 'Segoe UI' })]
              }),
              ...makeTextLines((currentReport.kunde || '').trim() || '-', { bold: true, size: 20, color: PALETTE.dark })
            ]
          }),
          new TableCell({
            width: { size: metaCols[1], type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: PALETTE.surface },
            borders: {
              left: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight }
            },
            margins: { top: 85, bottom: 85, left: 130, right: 130 },
            children: [
              new Paragraph({
                spacing: { after: 25 },
                children: [new TextRun({ text: 'PROJEKT / BAUVORHABEN', bold: true, size: 14, color: PALETTE.muted, font: 'Segoe UI' })]
              }),
              ...makeTextLines((currentReport.projekt || '').trim() || '-', { bold: true, size: 19, color: PALETTE.text })
            ]
          })
        ]
      }),
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            columnSpan: 2,
            width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            margins: { top: 80, bottom: 85, left: 130, right: 130 },
            children: [
              new Paragraph({
                spacing: { after: 25 },
                children: [new TextRun({ text: 'EINSATZORT / ADRESSE', bold: true, size: 14, color: PALETTE.muted, font: 'Segoe UI' })]
              }),
              ...makeTextLines((currentReport.adresse || '').trim() || '-', { size: 18, color: PALETTE.text })
            ]
          })
        ]
      })
    ]
  });

  // 4. Leistungspositionen-Tabelle (3 Modi: 'full', 'duration_only', 'none')
  const isFullMode = timeMode === 'full';
  const isDurationOnly = timeMode === 'duration_only';
  const isNoTimeMode = timeMode === 'none';

  const colWidthsPct = isFullMode
    ? [5, 8, 8, 8, 9, 14, 28, 20]
    : isDurationOnly
    ? [6, 11, 16, 39, 28]
    : [7, 17, 45, 31];
  const colWidths = colWidthsPct.map((p) => pctToDxa(p));
  colWidths[colWidths.length - 1] += PAGE_CONTENT_DXA - colWidths.reduce((a, b) => a + b, 0);

  const posHeaderLabels = isFullMode
    ? ['Pos.', 'Start', 'Ende', 'Pause', 'Dauer', 'Qualifikation', 'Tätigkeit', 'Material']
    : isDurationOnly
    ? ['Pos.', 'Dauer', 'Qualifikation', 'Tätigkeit', 'Material']
    : ['Pos.', 'Qualifikation', 'Tätigkeit', 'Material'];

  const posColIdx = 0;
  const durColIdx = isFullMode ? 4 : isDurationOnly ? 1 : -1;

  const posRows = [
    new TableRow({
      tableHeader: true,
      children: posHeaderLabels.map((label, cIdx) => new TableCell({
        width: { size: colWidths[cIdx], type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, fill: PALETTE.primary },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 95, bottom: 95, left: 70, right: 70 },
        children: [
          new Paragraph({
            alignment: cIdx === posColIdx || cIdx === durColIdx ? AlignmentType.CENTER : AlignmentType.LEFT,
            spacing: { before: 0, after: 0 },
            children: [new TextRun({ text: label.toUpperCase(), bold: true, size: 15, color: 'FFFFFF', font: 'Segoe UI' })]
          })
        ]
      }))
    })
  ];

  (currentReport.positionen || []).forEach((pos, idx) => {
    const isPauschalePos = pos.qualifikation === 'pauschale';
    const net = isPauschalePos ? null : calculateNetMinutes(pos);

    const hhmm = isPauschalePos
      ? 'Pauschal'
      : (net !== null
        ? `${String(Math.floor(net / 60)).padStart(2, '0')}:${String(net % 60).padStart(2, '0')}`
        : '-');
    const qualMeta = getQualificationMeta(pos.qualifikation);
    const qualText = uiPrefs.showPrices
      ? `${qualMeta.label}\n(${formatEuro(getQualificationRate(pos.qualifikation, currentReport))}${isPauschalePos ? ' pauschal' : '/Std.'})`
      : qualMeta.label;
    const rowFill = idx % 2 === 1 ? PALETTE.surface : 'FFFFFF';

    const taetigkeitBase = (pos.taetigkeit || '').trim() || '-';
    const sonstigesNote = (pos.sonstiges || '').trim();
    const taetigkeitFull = sonstigesNote ? `${taetigkeitBase}\nHinweis: ${sonstigesNote}` : taetigkeitBase;

    const pauseWordVal = isPauschalePos ? '-' : ((parseInt(pos.pause, 10) || 0) > 0 ? `${parseInt(pos.pause, 10)} Min.` : '-');
    const rowValues = isFullMode
      ? [
          String(idx + 1),
          pos.startzeit || '-',
          pos.endezeit || '-',
          pauseWordVal,
          hhmm,
          qualText,
          taetigkeitFull,
          (pos.material || '').trim() || '-'
        ]
      : isDurationOnly
      ? [
          String(idx + 1),
          hhmm,
          qualText,
          taetigkeitFull,
          (pos.material || '').trim() || '-'
        ]
      : [
          String(idx + 1),
          qualText,
          taetigkeitFull,
          (pos.material || '').trim() || '-'
        ];

    posRows.push(new TableRow({
      cantSplit: true,
      children: rowValues.map((val, cIdx) => {
        const isCenter = cIdx === posColIdx || cIdx === durColIdx || (isFullMode && cIdx >= 1 && cIdx <= 3);
        const isAccentCell = cIdx === durColIdx;
        return new TableCell({
          width: { size: colWidths[cIdx], type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, fill: isAccentCell ? PALETTE.primarySoft : rowFill },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 80, bottom: 80, left: 70, right: 70 },
          children: makeTextLines(val, {
            size: 17,
            bold: cIdx === posColIdx || cIdx === durColIdx,
            color: cIdx === durColIdx ? PALETTE.primary : (cIdx === posColIdx ? PALETTE.muted : PALETTE.text),
            alignment: isCenter ? AlignmentType.CENTER : AlignmentType.LEFT
          })
        });
      })
    }));
  });

  const billTotalsForWord = getReportBillingTotals(currentReport);
  const roundedMins = billTotalsForWord.totalNetMinutes;
  const totalHHMM = `${String(Math.floor(roundedMins / 60)).padStart(2, '0')}:${String(roundedMins % 60).padStart(2, '0')} Std.`;
  const activeQualSums = Object.values(billTotalsForWord.byQualification).filter((q) => (q.isFlat ? q.count > 0 : q.minutes > 0));

  if (!isNoTimeMode) {
    const leftSpan = isFullMode ? 4 : 1;
    const rightSpan = colWidths.length - leftSpan - 1;

    activeQualSums.forEach((qEntry) => {
      const qHHMM = qEntry.isFlat
        ? `${qEntry.count}×`
        : `${String(Math.floor(qEntry.minutes / 60)).padStart(2, '0')}:${String(qEntry.minutes % 60).padStart(2, '0')} Std.`;
      const qDecStr = `${qEntry.decHours.toFixed(2).replace('.', ',')} h`;
      const qDetailText = qEntry.isFlat
        ? (uiPrefs.showPrices ? `${qEntry.count} × ${formatEuro(qEntry.rate)} = ${formatEuro(qEntry.laborNet)}` : 'Pauschalposition')
        : (uiPrefs.showPrices ? `${qDecStr} × ${formatEuro(qEntry.rate)}/Std. = ${formatEuro(qEntry.laborNet)}` : `${qDecStr} (Dezimalstunden)`);
      posRows.push(new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            columnSpan: leftSpan,
            shading: { type: ShadingType.CLEAR, fill: PALETTE.surface },
            margins: { top: 70, bottom: 70, left: 80, right: 80 },
            children: makeTextLines(
              `Summe ${qEntry.label}:`,
              { bold: true, size: 16, color: PALETTE.muted, alignment: AlignmentType.RIGHT }
            )
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: PALETTE.surface },
            margins: { top: 70, bottom: 70, left: 70, right: 70 },
            children: makeTextLines(qHHMM, { bold: true, size: 17, color: PALETTE.dark, alignment: AlignmentType.CENTER })
          }),
          new TableCell({
            columnSpan: rightSpan,
            shading: { type: ShadingType.CLEAR, fill: PALETTE.surface },
            margins: { top: 70, bottom: 70, left: 80, right: 80 },
            children: makeTextLines(qDetailText, { size: 16, color: PALETTE.muted })
          })
        ]
      }));
    });

    posRows.push(new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          columnSpan: leftSpan,
          shading: { type: ShadingType.CLEAR, fill: PALETTE.primarySoft },
          margins: { top: 90, bottom: 90, left: 80, right: 80 },
          children: makeTextLines(
            isFullMode ? `GESAMT (${(currentReport.positionen || []).length} Positionen)` : `GESAMT (${(currentReport.positionen || []).length})`,
            { bold: true, size: 18, color: PALETTE.primary, alignment: AlignmentType.RIGHT }
          )
        }),
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: PALETTE.primarySoft },
          margins: { top: 90, bottom: 90, left: 70, right: 70 },
          children: makeTextLines(totalHHMM, { bold: true, size: 18, color: PALETTE.primary, alignment: AlignmentType.CENTER })
        }),
        new TableCell({
          columnSpan: rightSpan,
          shading: { type: ShadingType.CLEAR, fill: PALETTE.primarySoft },
          margins: { top: 90, bottom: 90, left: 80, right: 80 },
          children: makeTextLines(
            `${billTotalsForWord.decHours.toFixed(2).replace('.', ',')} Dezimalstunden • ${uiPrefs.roundTo15 ? 'inkl. 15-Minuten-Rundung' : 'minutengenaue Erfassung'}`,
            { italics: true, size: 16, color: PALETTE.muted }
          )
        })
      ]
    }));
  } else {
    posRows.push(new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          columnSpan: colWidths.length,
          shading: { type: ShadingType.CLEAR, fill: PALETTE.primarySoft },
          margins: { top: 90, bottom: 90, left: 100, right: 100 },
          children: makeTextLines(
            `Leistungsnachweis über ${(currentReport.positionen || []).length} ${(currentReport.positionen || []).length === 1 ? 'Position' : 'Positionen'}`,
            { bold: true, size: 18, color: PALETTE.primary }
          )
        })
      ]
    }));
  }

  const positionsTable = new Table({
    width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
    columnWidths: colWidths,
    borders: modernTableBorders,
    rows: posRows
  });

  const docChildren = [
    letterheadTable,
    titleTable,
    metaTable,
    new Paragraph({
      spacing: { before: 200, after: 70 },
      keepNext: true,
      children: [
        new TextRun({ text: 'AUSGEFÜHRTE LEISTUNGEN & POSITIONEN', bold: true, size: 16, color: PALETTE.primary, font: 'Segoe UI' })
      ]
    }),
    positionsTable
  ];

  // 5. Optional: Abrechnung / Kalkulation (wenn "Preise anzeigen" aktiv)
  if (uiPrefs.showPrices) {
    const bill = billTotalsForWord;
    const qualLaborLines = Object.values(bill.byQualification)
      .filter((q) => (q.isFlat ? q.count > 0 : q.minutes > 0))
      .map((q) =>
        q.isFlat
          ? [`Pauschale (${q.count}× ${formatEuro(q.rate)})`, formatEuro(q.laborNet), 'normal']
          : [`Arbeitszeit ${q.label} (${q.decHours.toFixed(2).replace('.', ',')} Std. × ${formatEuro(q.rate)}/Std.)`, formatEuro(q.laborNet), 'normal']
      );
    if (qualLaborLines.length === 0) {
      qualLaborLines.push([`Arbeitszeit (${bill.decHours.toFixed(2).replace('.', ',')} Std.)`, formatEuro(bill.laborNet), 'normal']);
    }
    const billRowsData = [
      ...qualLaborLines,
      ['Anfahrtspauschale / Fahrtkosten', formatEuro(bill.travelCost), 'normal'],
      ['Materialpauschale / -kosten', formatEuro(bill.materialCost), 'normal'],
      ['Zwischensumme Netto', formatEuro(bill.totalNet), 'subtotal'],
      [`zzgl. ${bill.vatRate} % MwSt.`, formatEuro(bill.vatAmount), 'normal'],
      ['GESAMTBETRAG BRUTTO', formatEuro(bill.totalGross), 'total']
    ];

    const billCols = [pctToDxa(75), PAGE_CONTENT_DXA - pctToDxa(75)];
    const billingTable = new Table({
      width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
      columnWidths: billCols,
      borders: {
        top: { style: BorderStyle.SINGLE, size: 6, color: PALETTE.emeraldMid },
        bottom: { style: BorderStyle.SINGLE, size: 8, color: PALETTE.emeraldMid },
        left: noBorderSide,
        right: noBorderSide,
        insideHorizontal: lightGridBorder,
        insideVertical: noBorderSide
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              columnSpan: 2,
              shading: { type: ShadingType.CLEAR, fill: PALETTE.emeraldDark },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: makeTextLines('ABRECHNUNG & KALKULATION', { bold: true, size: 16, color: 'FFFFFF' })
            })
          ]
        }),
        ...billRowsData.map(([lbl, val, rowType]) => {
          const isTotal = rowType === 'total';
          const isSubtotal = rowType === 'subtotal';
          const fill = isTotal ? PALETTE.emeraldSoft : (isSubtotal ? PALETTE.surface : 'FFFFFF');
          return new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: billCols[0], type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill },
                margins: { top: isTotal ? 80 : 65, bottom: isTotal ? 80 : 65, left: 120, right: 100 },
                children: makeTextLines(lbl, {
                  bold: isTotal || isSubtotal,
                  size: isTotal ? 19 : 17,
                  color: isTotal ? PALETTE.emeraldDark : PALETTE.text
                })
              }),
              new TableCell({
                width: { size: billCols[1], type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, fill },
                margins: { top: isTotal ? 80 : 65, bottom: isTotal ? 80 : 65, left: 100, right: 120 },
                children: makeTextLines(val, {
                  bold: isTotal || isSubtotal,
                  size: isTotal ? 19 : 17,
                  color: isTotal ? PALETTE.emeraldDark : PALETTE.dark,
                  alignment: AlignmentType.RIGHT
                })
              })
            ]
          });
        })
      ]
    });

    docChildren.push(
      new Paragraph({ spacing: { before: 180, after: 40 }, children: [] }),
      billingTable
    );
  }

  // 6. Leistungsbestätigung & Unterschriften als moderne Unterschriften-Karten
  docChildren.push(
    new Paragraph({
      spacing: { before: 220, after: 35 },
      keepNext: true,
      children: [new TextRun({ text: 'LEISTUNGSBESTÄTIGUNG & UNTERSCHRIFTEN', bold: true, size: 16, color: PALETTE.primary, font: 'Segoe UI' })]
    }),
    new Paragraph({
      spacing: { after: 110 },
      keepNext: true,
      children: [new TextRun({
        text: 'Die fachgerechte Ausführung der aufgeführten Handwerksleistungen sowie der angegebene Zeit- und Materialaufwand werden hiermit bestätigt.',
        size: 17,
        color: PALETTE.muted,
        font: 'Segoe UI'
      })]
    })
  );

  const sigCols = [pctToDxa(48), pctToDxa(4), PAGE_CONTENT_DXA - pctToDxa(48) - pctToDxa(4)];
  const buildSigCell = (dataUrl, placeDateText, roleTitle, subLabel) => {
    const cellParas = [
      new Paragraph({
        spacing: { after: 30 },
        children: [new TextRun({ text: roleTitle.toUpperCase(), bold: true, size: 14, color: PALETTE.muted, font: 'Segoe UI' })]
      })
    ];
    if (placeDateText) {
      cellParas.push(new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: placeDateText, size: 17, bold: true, color: PALETTE.dark, font: 'Segoe UI' })]
      }));
    }
    if (dataUrl) {
      try {
        cellParas.push(new Paragraph({
          spacing: { after: 35 },
          children: [
            new ImageRun({
              data: dataUrlToUint8Array(dataUrl),
              transformation: { width: 170, height: 52 }
            })
          ]
        }));
      } catch (e) {
        cellParas.push(new Paragraph({ spacing: { before: 440 }, children: [] }));
      }
    } else {
      cellParas.push(new Paragraph({ spacing: { before: 480 }, children: [] }));
    }

    cellParas.push(new Paragraph({
      border: { top: { style: BorderStyle.SINGLE, size: 6, color: PALETTE.border } },
      spacing: { before: 40, after: 0 },
      children: [new TextRun({ text: subLabel, size: 16, color: PALETTE.muted, font: 'Segoe UI' })]
    }));

    return new TableCell({
      width: { size: sigCols[0], type: WidthType.DXA },
      shading: { type: ShadingType.CLEAR, fill: PALETTE.surface },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight },
        left: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight },
        right: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight }
      },
      margins: { top: 90, bottom: 90, left: 120, right: 120 },
      children: cellParas
    });
  };

  const signaturesTable = new Table({
    width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA },
    columnWidths: sigCols,
    borders: noBorders,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          buildSigCell(
            isValidImageDataUrl(sigs.contractor) ? sigs.contractor : '',
            sigs.contractorPlaceDate || buildDefaultSignaturePlaceDate('contractor', currentReport),
            'Auftragnehmer',
            `Ort, Datum / Unterschrift (${comp.name || DEFAULT_COMPANY_DATA.name})`
          ),
          new TableCell({ width: { size: sigCols[1], type: WidthType.DXA }, children: [new Paragraph({ children: [] })] }),
          buildSigCell(
            isValidImageDataUrl(sigs.customer) ? sigs.customer : '',
            sigs.customerPlaceDate || buildDefaultSignaturePlaceDate('customer', currentReport),
            'Auftraggeber',
            'Ort, Datum / Unterschrift Kunde'
          )
        ]
      })
    ]
  });

  docChildren.push(signaturesTable);

  // 7. Anlage: Fotodokumentation (eigene Seite, moderne Karten-Darstellung)
  if (photos.length > 0) {
    docChildren.push(
      new Paragraph({
        children: [new PageBreak()]
      }),
      new Paragraph({
        spacing: { after: 30 },
        keepNext: true,
        children: [new TextRun({ text: 'ANLAGE: FOTODOKUMENTATION', bold: true, size: 28, color: PALETTE.dark, font: 'Segoe UI' })]
      }),
      new Paragraph({
        spacing: { after: 150 },
        keepNext: true,
        border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: PALETTE.primary } },
        children: [new TextRun({
          text: `Beleg-Nr.: ${currentReport.id || '-'} • Datum: ${germanDate} • Kunde: ${currentReport.kunde || '-'}`,
          size: 17,
          color: PALETTE.muted,
          font: 'Segoe UI'
        })]
      })
    );

    const photoCols = [pctToDxa(40), PAGE_CONTENT_DXA - pctToDxa(40)];
    const photoTableRows = [
      new TableRow({
        tableHeader: true,
        children: [
          new TableCell({
            width: { size: photoCols[0], type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: PALETTE.primary },
            margins: { top: 85, bottom: 85, left: 110, right: 110 },
            children: makeTextLines('BESCHREIBUNG & AUFNAHMEDATEN', { bold: true, size: 15, color: 'FFFFFF' })
          }),
          new TableCell({
            width: { size: photoCols[1], type: WidthType.DXA },
            shading: { type: ShadingType.CLEAR, fill: PALETTE.primary },
            margins: { top: 85, bottom: 85, left: 110, right: 110 },
            children: makeTextLines('FOTO-NACHWEIS', { bold: true, size: 15, color: 'FFFFFF' })
          })
        ]
      })
    ];

    photos.forEach((photo, idx) => {
      const origW = photo.width || 800;
      const origH = photo.height || 600;
      const targetW = 315;
      const targetH = Math.round((origH * targetW) / origW);

      const tagSuffix = photo.tag ? ` [${photo.tag.toUpperCase()}]` : '';
      const metaParts = [];
      if (photo.timestamp) metaParts.push(`Aufnahme: ${photo.timestamp}`);
      if (photo.gpsText) metaParts.push(`GPS: ${photo.gpsText}`);

      const descParas = [
        new Paragraph({
          spacing: { after: 65 },
          children: [
            new TextRun({ text: `Foto ${idx + 1}`, bold: true, size: 20, color: PALETTE.primary, font: 'Segoe UI' }),
            ...(tagSuffix ? [new TextRun({ text: tagSuffix, bold: true, size: 16, color: PALETTE.amber, font: 'Segoe UI' })] : [])
          ]
        }),
        ...makeTextLines((photo.caption || '').trim() || 'Ohne Beschreibung', { size: 18, color: PALETTE.text })
      ];

      if (metaParts.length > 0) {
        descParas.push(new Paragraph({
          spacing: { before: 90 },
          children: [new TextRun({ text: metaParts.join('\n'), size: 15, color: PALETTE.muted, font: 'Segoe UI' })]
        }));
      }

      let imgPara;
      try {
        if (!isValidImageDataUrl(photo.dataUrl)) throw new Error('Ungültige Bilddaten');
        const maxPhotoH = 260;
        let finalW = targetW;
        let finalH = targetH;
        if (finalH > maxPhotoH) {
          finalW = Math.round((finalW * maxPhotoH) / finalH);
          finalH = maxPhotoH;
        }
        imgPara = new Paragraph({
          alignment: AlignmentType.CENTER,
          keepLines: true,
          children: [
            new ImageRun({
              data: dataUrlToUint8Array(photo.dataUrl),
              transformation: { width: finalW, height: finalH }
            })