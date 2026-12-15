'use strict';

// =========================================================================
// AUSGABE-CENTER: WORD (.DOCX), EXCEL (.XLSX) & TEILEN
// =========================================================================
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


async function ensureCloudPhotosLoadedForExport() {
 if (
  (!Array.isArray(currentReport.fotos) || currentReport.fotos.length === 0) &&
  Number(currentReport.cloudPhotoCount || 0) > 0 &&
  typeof reloadCurrentReportPhotosFromCloud === 'function'
 ) {
  try {
   await reloadCurrentReportPhotosFromCloud(true);
  } catch (e) {}
 }
}

function isValidRasterDataUrl(url) {
 return typeof url === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\r\n]+$/.test(url.trim()) && url.split(',')[1].length > 20;
}

async function normalizePhotoForOfficeEmbed(photo) {
 if (!photo || !isValidRasterDataUrl(photo.dataUrl)) return null;
 const dataUrl = photo.dataUrl.trim();
 let width = Number(photo.width) || 0;
 let height = Number(photo.height) || 0;

 if ((!width || !height) && typeof getImageDimensionsFromDataUrl === 'function') {
  try {
   const dims = await getImageDimensionsFromDataUrl(dataUrl);
   width = Number(dims?.width) || 0;
   height = Number(dims?.height) || 0;
  } catch (e) {}
 }
 if (!width || !height) {
  width = 800;
  height = 600;
 }

 const mimeMatch = dataUrl.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,/i);
 const rawSub = mimeMatch ? mimeMatch[1].toLowerCase() : '';
 if (rawSub === 'png') {
  return { dataUrl, extension: 'png', mimeType: 'image/png', width, height };
 }
 if (rawSub === 'jpeg' || rawSub === 'jpg') {
  return { dataUrl, extension: 'jpeg', mimeType: 'image/jpeg', width, height };
 }

 // WebP, GIF, BMP etc. über Canvas nach JPEG konvertieren (für Word & ExcelJS)
 return new Promise((resolve) => {
  try {
   const img = new Image();
   img.onload = () => {
    const w = img.naturalWidth || width || 800;
    const h = img.naturalHeight || height || 600;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.9);
    resolve({ dataUrl: jpegUrl, extension: 'jpeg', mimeType: 'image/jpeg', width: w, height: h });
   };
   img.onerror = () => resolve(null);
   img.src = dataUrl;
  } catch (e) {
   resolve(null);
  }
 });
}

async function createWordBufferAndFilename(timeMode = uiPrefs.wordTimeMode || 'full') { 
if (typeof window.docx === 'undefined') return null; 
await ensureCloudPhotosLoadedForExport();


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
Header, 
Footer, 
PageNumber, 
NumberFormat 
} = window.docx; 

const germanDate = formatDateGerman(currentReport.datum); 
const comp = masterData.company || DEFAULT_COMPANY_DATA; 
const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : []; 
const sigs = currentReport.signatures || {}; 
const hasContractorSig = Boolean(sigs.contractor && sigs.contractor.includes(',')); 
const hasCustomerSig = Boolean(sigs.customer && sigs.customer.includes(',')); 

// Moderne Farbpalette (Slate & Deep Royal Blue + Warm Amber Akzent) 
const PALETTE = { 
primary: '1E3A8A', // Tiefes Handwerks-Blau (Slate/Royal) 
primaryMid: '1D4ED8', // Akzent-Blau 
primarySoft: 'EFF6FF', // Helles Blau-Tint 
primaryTint: 'DBEAFE', // Rahmen-Blau 
dark: '0F172A', // Anthrazit / Slate 900 
text: '1E293B', // Slate 800 
muted: '64748B', // Slate 500 
subtle: '94A3B8', // Slate 400 
border: 'CBD5E1', // Slate 300 
borderLight: 'E2E8F0', // Slate 200 
surface: 'F8FAFC', // Slate 50 (Zebra / Karten) 
emeraldDark: '065F46', // Preis-Highlight 
emeraldSoft: 'ECFDF5', // Preis-Tint 
emeraldMid: '059669', // Preis-Akzent 
amber: 'B45309' // Warmes Holz-Amber 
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
const isValidImageDataUrl = (url) => typeof url === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\r\n]+$/.test(url.trim()) && url.split(',')[1].length > 20;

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

let totalNetMinutes = 0; 
const wordPositionen = Array.isArray(currentReport.positionen) ? currentReport.positionen : [];
wordPositionen.forEach((pos, idx) => { 
const isPauschalePos = pos.qualifikation === 'pauschale'; 
const net = isPauschalePos ? null : calculateNetMinutes(pos); 
if (!isPauschalePos && net !== null && net > 0) totalNetMinutes += net; 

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

const pauseWordVal = isPauschalePos ? '-' : ((parseInt(pos.pause, 10) || 0) > 0 ? `${parseInt(pos.pause, 10)} Min.` : '-'); 
const rowValues = isFullMode 
? [ 
String(idx + 1), 
pos.startzeit || '-', 
pos.endezeit || '-', 
pauseWordVal, 
hhmm, 
qualText, 
(pos.taetigkeit || '').trim() || '-', 
(pos.material || '').trim() || '-' 
] 
: isDurationOnly 
? [ 
String(idx + 1), 
hhmm, 
qualText, 
(pos.taetigkeit || '').trim() || '-', 
(pos.material || '').trim() || '-' 
] 
: [ 
String(idx + 1), 
qualText, 
(pos.taetigkeit || '').trim() || '-', 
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

const totalHHMM = `${String(Math.floor(totalNetMinutes / 60)).padStart(2, '0')}:${String(totalNetMinutes % 60).padStart(2, '0')} Std.`; 
const billTotalsForWord = getReportBillingTotals(currentReport); 
const activeQualSums = Object.values(billTotalsForWord.byQualification).filter((q) => q.isFlat ? q.count > 0 : q.minutes > 0); 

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
isFullMode ? `GESAMT (${wordPositionen.length} Positionen)` : `GESAMT (${wordPositionen.length})`, 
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
`Leistungsnachweis über ${wordPositionen.length} ${wordPositionen.length === 1 ? 'Position' : 'Positionen'}`, 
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
const bill = getReportBillingTotals(currentReport); 
const qualLaborLines = Object.values(bill.byQualification) 
.filter((q) => q.isFlat ? q.count > 0 : q.minutes > 0) 
.map((q) => q.isFlat 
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

for (let idx = 0; idx < photos.length; idx++) { 
const photo = photos[idx];
const normPhoto = await normalizePhotoForOfficeEmbed(photo);
const origW = normPhoto ? normPhoto.width : (photo.width || 800); 
const origH = normPhoto ? normPhoto.height : (photo.height || 600); 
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
if (!normPhoto || !isValidImageDataUrl(normPhoto.dataUrl)) throw new Error('Ungültige Bilddaten');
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
data: dataUrlToUint8Array(normPhoto.dataUrl), 
transformation: { width: finalW, height: finalH } 
}) 
] 
}); 
} catch (e) { 
imgPara = new Paragraph({ children: [new TextRun({ text: '[Bild konnte nicht eingebettet werden]', size: 17, color: 'DC2626' })] }); 
} 

photoTableRows.push(new TableRow({ 
cantSplit: true, 
children: [ 
new TableCell({ 
width: { size: photoCols[0], type: WidthType.DXA }, 
shading: { type: ShadingType.CLEAR, fill: idx % 2 === 1 ? PALETTE.surface : 'FFFFFF' }, 
margins: { top: 100, bottom: 100, left: 110, right: 110 }, 
children: descParas 
}), 
new TableCell({ 
width: { size: photoCols[1], type: WidthType.DXA }, 
shading: { type: ShadingType.CLEAR, fill: idx % 2 === 1 ? PALETTE.surface : 'FFFFFF' }, 
margins: { top: 100, bottom: 100, left: 110, right: 110 }, 
children: [imgPara] 
}) 
] 
})); 
} 

docChildren.push(new Table({ 
width: { size: PAGE_CONTENT_DXA, type: WidthType.DXA }, 
columnWidths: photoCols,
borders: modernTableBorders, 
rows: photoTableRows 
})); 
} 

const doc = new Document({ 
creator: comp.name || 'Leistungsnachweis & Stundenzettel', 
title: `Leistungsnachweis ${currentReport.id || ''}`, 
description: 'Handwerks-Leistungsnachweis und Stundenzettel', 
sections: [ 
{ 
properties: { 
page: { 
margin: { 
top: 680, 
right: 680, 
bottom: 720, 
left: 680 
}, 
pageNumbers: { 
start: 1, 
formatType: NumberFormat.DECIMAL 
} 
} 
}, 
footers: { 
default: new Footer({ 
children: [ 
new Paragraph({ 
alignment: AlignmentType.RIGHT, 
border: { top: { style: BorderStyle.SINGLE, size: 4, color: PALETTE.borderLight } }, 
spacing: { before: 60, after: 0 }, 
children: [ 
new TextRun({ 
text: `${comp.name || DEFAULT_COMPANY_DATA.name} • Beleg ${currentReport.id || '-'} • Seite `, 
size: 15, 
color: PALETTE.subtle, 
font: 'Segoe UI' 
}), 
new TextRun({ 
children: [PageNumber.CURRENT], 
size: 15, 
bold: true, 
color: PALETTE.muted, 
font: 'Segoe UI' 
}), 
new TextRun({ 
text: ' von ', 
size: 15, 
color: PALETTE.subtle, 
font: 'Segoe UI' 
}), 
new TextRun({ 
children: [PageNumber.TOTAL_PAGES], 
size: 15, 
bold: true, 
color: PALETTE.muted, 
font: 'Segoe UI' 
}) 
] 
}) 
] 
}) 
}, 
children: docChildren 
} 
] 
}); 

const safeName = (currentReport.kunde || 'Leistungsnachweis') 
.trim() 
.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_') 
.substring(0, 30); 
const filename = `${safeName}_${currentReport.id}_${currentReport.datum || getTodayISO()}.docx`; 

const blob = await Packer.toBlob(doc); 
return { blob, filename }; 
} 

function refreshOutputHubChecklist() { 
document.getElementById('hub-doc-badge').textContent = currentReport.id || 'Entwurf'; 
document.getElementById('hub-doc-subtitle').textContent = 
`${currentReport.kunde || 'Ohne Kundenname'} • ${formatDateGerman(currentReport.datum)}`; 

let totalMins = 0; 
(currentReport.positionen || []).forEach((p) => { 
if (p.qualifikation === 'pauschale') return;
const m = calculateNetMinutes(p); 
if (m !== null && m > 0) totalMins += m; 
}); 
const dur = formatDuration(totalMins); 
document.getElementById('hub-total-summary').textContent = `${dur.hhmm} Std. (${dur.decimal})`; 

const hasCustomer = Boolean((currentReport.kunde || '').trim()); 
const hasContractorSig = Boolean(currentReport.signatures?.contractor); 
const hasCustomerSig = Boolean(currentReport.signatures?.customer); 
const localPhotoCount = Array.isArray(currentReport.fotos) ? currentReport.fotos.length : 0;
const cloudOnlyPhotos = localPhotoCount === 0 ? Number(currentReport.cloudPhotoCount || 0) : 0;
const photoCount = localPhotoCount > 0 ? localPhotoCount : cloudOnlyPhotos; 
const showPrices = Boolean(uiPrefs.showPrices); 

const checks = [ 
{ label: 'Kunde & Ort', value: hasCustomer ? 'Vollständig' : 'Kunde fehlt', ok: hasCustomer }, 
{ label: 'Unterschriften', value: `AN ${hasContractorSig ? '✓' : '✗'} • AG ${hasCustomerSig ? '✓' : '✗'}`, ok: hasContractorSig && hasCustomerSig }, 
{ label: 'Preise', value: showPrices ? 'Eingeblendet' : 'Ausgeblendet', ok: true }, 
{ label: 'Foto-Anlage', value: photoCount > 0 ? `${photoCount} ${photoCount === 1 ? 'Foto' : 'Fotos'}` : 'Keine Fotos', ok: photoCount > 0 } 
]; 

document.getElementById('hub-checklist-grid').innerHTML = checks.map((c) => ` 
<div class="p-2 rounded-lg border ${c.ok ? 'bg-white border-slate-200' : 'bg-amber-50/70 border-amber-200'}"> 
<div class="text-[10px] font-semibold text-slate-500">${c.label}</div> 
<div class="text-xs font-bold ${c.ok ? 'text-slate-800' : 'text-amber-800'} mt-0.5">${c.value}</div> 
</div> 
`).join(''); 

const priceCb = document.getElementById('hub-toggle-prices'); 
if (priceCb) priceCb.checked = showPrices; 

const activeMode = uiPrefs.wordTimeMode || 'full'; 
document.querySelectorAll('#hub-time-mode-group .hub-time-btn').forEach((btn) => { 
const selected = btn.dataset.hubTimeMode === activeMode; 
btn.className = selected 
? 'hub-time-btn flex items-start gap-2.5 p-2.5 rounded-xl border border-brand-500 bg-brand-50/70 text-brand-900 text-left transition-soft' 
: 'hub-time-btn flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-left transition-soft'; 
}); 

document.getElementById('share-preview-text').value = buildShareSummaryText(); 
const attachBox = document.getElementById('share-attachments-box'); 
if (photoCount > 0) { 
attachBox.classList.remove('hidden'); 
document.getElementById('share-attachments-label').textContent = 
`${photoCount} ${photoCount === 1 ? 'Foto ist' : 'Fotos sind'} am Beleg angehängt:`; 
} else { 
attachBox.classList.add('hidden'); 
} 
} 

function openOutputHubModal(showPreviewDirectly = false) { 
const modal = document.getElementById('output-hub-modal'); 
if (!modal) return; 
refreshOutputHubChecklist(); 
const previewBox = document.getElementById('hub-share-preview-box'); 
if (previewBox) { 
previewBox.classList.toggle('hidden', !showPreviewDirectly); 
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

function openWordExportModal() { 
openOutputHubModal(false); 
} 

function closeWordExportModal() { 
closeOutputHubModal(); 
} 

async function exportToWord(timeMode = 'full') { 
closeOutputHubModal(); 
uiPrefs.wordTimeMode = timeMode; 
savePrefs(); 
const modeLabels = { 
full: 'Word-Dokument (mit Start-, Endezeiten & Dauer) wird erstellt...', 
duration_only: 'Word-Dokument (ohne Start-/Endezeiten) wird erstellt...', 
none: 'Word-Dokument (ohne Zeitspalten & Dauer) wird erstellt...' 
}; 
try { 
showToast(modeLabels[timeMode] || modeLabels.full, 'info'); 
const result = await createWordBufferAndFilename(timeMode); 
if (!result) { 
showToast('Word-Modul (.docx) ist ohne Internetverbindung nicht im Cache. Bitte Seite einmalig online öffnen oder „Drucken / PDF“ nutzen.', 'error'); 
return; 
} 
const url = URL.createObjectURL(result.blob); 
const a = document.createElement('a'); 
a.href = url; 
a.download = result.filename; 
document.body.appendChild(a); 
a.click(); 
document.body.removeChild(a); 
setTimeout(() => URL.revokeObjectURL(url), 1000); 
showToast(`Word-Datei „${result.filename}“ erstellt.`, 'success'); 
} catch (err) { 
console.error(err); 
showToast('Fehler beim Erstellen der Word-Datei.', 'error'); 
} 
} 

// ========================================================================= 
// EXCEL-EXPORT (.XLSX) 
// ========================================================================= 
async function createExcelBufferAndFilename() { 
if (typeof window.ExcelJS === 'undefined') return null; 
await ensureCloudPhotosLoadedForExport(); 

const workbook = new window.ExcelJS.Workbook(); 
const comp = masterData.company || DEFAULT_COMPANY_DATA; 
workbook.creator = comp.name || 'Leistungsnachweis'; 
workbook.created = new Date(); 

const sheet = workbook.addWorksheet('Leistungsnachweis', { 
pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } 
}); 

const germanDate = formatDateGerman(currentReport.datum); 
const bill = getReportBillingTotals(currentReport); 
const totalDur = formatDuration(bill.totalNetMinutes); 

sheet.columns = [ 
{ width: 7 }, // Pos. 
{ width: 11 }, // Start 
{ width: 11 }, // Ende 
{ width: 12 }, // Pause 
{ width: 14 }, // Dauer 
{ width: 18 }, // Qualifikation 
{ width: 38 }, // Tätigkeit 
{ width: 30 }, // Material 
{ width: 26 } // Sonstiges 
]; 

// Kopfbereich Firma & Beleg 
sheet.mergeCells('A1:F1'); 
sheet.getCell('A1').value = comp.name || DEFAULT_COMPANY_DATA.name; 
sheet.getCell('A1').font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FF1E3A8A' } }; 

sheet.mergeCells('G1:I1'); 
sheet.getCell('G1').value = `LEISTUNGSNACHWEIS ${currentReport.id || ''}`; 
sheet.getCell('G1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } }; 
sheet.getCell('G1').alignment = { horizontal: 'right' }; 

sheet.mergeCells('A2:F2'); 
sheet.getCell('A2').value = [comp.street, comp.city, comp.phone ? `Tel.: ${comp.phone}` : '', comp.email].filter(Boolean).join(' • '); 
sheet.getCell('A2').font = { name: 'Calibri', size: 10, color: { argb: 'FF64748B' } }; 

sheet.mergeCells('G2:I2'); 
sheet.getCell('G2').value = `Datum: ${germanDate}`; 
sheet.getCell('G2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } }; 
sheet.getCell('G2').alignment = { horizontal: 'right' }; 

// Auftragsinformationen 
const metaRows = [ 
['Kunde / Auftraggeber:', (currentReport.kunde || '').trim() || '-'], 
['Projekt / Bauvorhaben:', (currentReport.projekt || '').trim() || '-'], 
['Einsatzort / Adresse:', ((currentReport.adresse || '').trim() || '-').replace(/\r?\n/g, ', ')] 
]; 
metaRows.forEach((mRow, idx) => { 
const rNum = 4 + idx; 
sheet.mergeCells(`A${rNum}:B${rNum}`); 
sheet.getCell(`A${rNum}`).value = mRow[0]; 
sheet.getCell(`A${rNum}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF475569' } }; 
sheet.getCell(`A${rNum}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }; 

sheet.mergeCells(`C${rNum}:I${rNum}`); 
sheet.getCell(`C${rNum}`).value = mRow[1]; 
sheet.getCell(`C${rNum}`).font = { name: 'Calibri', size: 10, bold: idx === 0, color: { argb: 'FF0F172A' } }; 
sheet.getCell(`C${rNum}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }; 

for (let c = 1; c <= 9; c++) { 
sheet.getRow(rNum).getCell(c).border = { 
top: { style: 'thin', color: { argb: 'FFE2E8F0' } }, 
bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } }, 
left: c === 1 ? { style: 'thin', color: { argb: 'FFE2E8F0' } } : undefined, 
right: c === 9 ? { style: 'thin', color: { argb: 'FFE2E8F0' } } : undefined 
}; 
} 
}); 

// Tabellenkopf Positionen 
const headerRowNum = 8; 
const headers = ['Pos.', 'Start', 'Ende', 'Pause (Min.)', 'Arbeitszeit', 'Qualifikation', 'Tätigkeit', 'Material', 'Sonstiges']; 
const headerRow = sheet.getRow(headerRowNum); 
headerRow.height = 24; 
headers.forEach((hText, idx) => { 
const cell = headerRow.getCell(idx + 1); 
cell.value = hText; 
cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; 
cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; 
cell.alignment = { vertical: 'middle', horizontal: idx <= 4 ? 'center' : 'left', wrapText: true }; 
}); 

// Positionszeilen 
let curRow = headerRowNum + 1; 
(currentReport.positionen || []).forEach((pos, idx) => { 
const isPauschale = pos.qualifikation === 'pauschale'; 
const net = isPauschale ? null : calculateNetMinutes(pos); 
const durObj = formatDuration(net); 
const qualMeta = getQualificationMeta(pos.qualifikation); 
const qualRate = getQualificationRate(pos.qualifikation, currentReport); 
const qualText = uiPrefs.showPrices 
? `${qualMeta.label} (${formatEuro(qualRate)}${isPauschale ? ' pauschal' : '/Std.'})` 
: qualMeta.label; 
const pauseVal = isPauschale ? '-' : ((parseInt(pos.pause, 10) || 0) > 0 ? parseInt(pos.pause, 10) : 0); 

const row = sheet.getRow(curRow); 
const vals = [ 
idx + 1, 
isPauschale ? '-' : (pos.startzeit || '-'), 
isPauschale ? '-' : (pos.endezeit || '-'), 
pauseVal, 
isPauschale ? 'Pauschale' : `${durObj.hhmm} (${durObj.decimal})`, 
qualText, 
(pos.taetigkeit || '').trim() || '-', 
(pos.material || '').trim() || '-', 
(pos.sonstiges || '').trim() || '-' 
]; 

vals.forEach((v, cIdx) => { 
const cell = row.getCell(cIdx + 1); 
cell.value = v; 
cell.font = { 
name: 'Calibri', 
size: 10, 
bold: cIdx === 0 || cIdx === 4, 
color: { argb: cIdx === 4 ? 'FF1D4ED8' : 'FF1E293B' } 
}; 
if (idx % 2 === 1) { 
cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }; 
} 
cell.alignment = { 
vertical: 'top', 
horizontal: cIdx <= 4 ? 'center' : 'left', 
wrapText: true 
}; 
cell.border = { 
top: { style: 'thin', color: { argb: 'FFE2E8F0' } }, 
bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } }, 
left: { style: 'thin', color: { argb: 'FFF1F5F9' } }, 
right: { style: 'thin', color: { argb: 'FFF1F5F9' } } 
}; 
}); 

const calcWrappedLines = (txt, colWidth) => {
const usable = Math.max(8, colWidth - 3);
return String(txt || '').split(/\r?\n/).reduce((sum, seg) => {
 return sum + Math.max(1, Math.ceil(seg.length / usable));
}, 0);
};
const maxLines = Math.max( 
1, 
calcWrappedLines(qualText, 18),
calcWrappedLines(pos.taetigkeit, 38),
calcWrappedLines(pos.material, 30),
calcWrappedLines(pos.sonstiges, 26)
); 
row.height = Math.max(22, maxLines * 15 + 8); 
curRow++; 
}); 

// Summenzeile Arbeitszeit 
const sumRow = sheet.getRow(curRow); 
sumRow.height = 24; 
sheet.mergeCells(`A${curRow}:D${curRow}`); 
sumRow.getCell(1).value = `GESAMT (${(currentReport.positionen || []).length} Positionen):`; 
sumRow.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' }; 

sumRow.getCell(5).value = `${totalDur.hhmm} (${totalDur.decimal})`; 
sumRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' }; 

sheet.mergeCells(`F${curRow}:I${curRow}`); 
sumRow.getCell(6).value = uiPrefs.roundTo15 ? 'Inkl. 15-Minuten-Rundung' : 'Minutengenaue Erfassung'; 
sumRow.getCell(6).alignment = { horizontal: 'left', vertical: 'middle' }; 

for (let c = 1; c <= 9; c++) { 
const cell = sumRow.getCell(c); 
cell.font = { name: 'Calibri', size: 10, bold: c <= 5, italic: c >= 6, color: { argb: c <= 5 ? 'FF1E3A8A' : 'FF64748B' } }; 
cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } }; 
cell.border = { 
top: { style: 'medium', color: { argb: 'FF1E3A8A' } }, 
bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } } 
}; 
} 
curRow += 2; 

// Optionale Abrechnung / Preise 
if (uiPrefs.showPrices) { 
const qualLaborLines = Object.values(bill.byQualification || {})
.filter((q) => q.isFlat ? q.count > 0 : q.minutes > 0)
.map((q) => q.isFlat
? [`Pauschale (${q.count}× ${formatEuro(q.rate)}):`, q.laborNet, 'normal']
: [`Arbeitszeit ${q.label} (${q.decHours.toFixed(2).replace('.', ',')} Std. × ${formatEuro(q.rate)}/Std.):`, q.laborNet, 'normal']
);
if (qualLaborLines.length === 0) {
qualLaborLines.push(['Arbeitslohn (netto):', bill.laborNet, 'normal']);
}
const priceLines = [ 
...qualLaborLines,
['Anfahrt / Fahrtkosten (netto):', bill.travelCost, 'normal'], 
['Materialpauschale / -kosten (netto):', bill.materialCost, 'normal'], 
['Zwischensumme Netto:', bill.totalNet, 'subtotal'], 
[`zzgl. ${bill.vatRate} % MwSt.:`, bill.vatAmount, 'normal'], 
['GESAMTBETRAG BRUTTO:', bill.totalGross, 'total'] 
]; 
priceLines.forEach(([label, amount, rowType]) => { 
const r = sheet.getRow(curRow); 
const isTotal = rowType === 'total'; 
const isSubtotal = rowType === 'subtotal'; 
r.height = isTotal ? 23 : 20; 
sheet.mergeCells(`F${curRow}:H${curRow}`); 
r.getCell(6).value = label; 
r.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' }; 
r.getCell(9).value = amount; 
r.getCell(9).numFmt = '#,##0.00 "€"'; 
r.getCell(9).alignment = { horizontal: 'right', vertical: 'middle' }; 

for (let c = 6; c <= 9; c++) { 
const cell = r.getCell(c); 
cell.font = { 
name: 'Calibri', 
size: isTotal ? 11 : 10, 
bold: isTotal || isSubtotal, 
color: { argb: isTotal ? 'FF065F46' : 'FF0F172A' } 
}; 
cell.fill = { 
type: 'pattern', 
pattern: 'solid', 
fgColor: { argb: isTotal ? 'FFECFDF5' : (isSubtotal ? 'FFF8FAFC' : 'FFFFFFFF') } 
}; 
cell.border = { 
top: { style: isTotal || isSubtotal ? 'thin' : 'hair', color: { argb: 'FFCBD5E1' } }, 
bottom: { style: isTotal ? 'double' : 'thin', color: { argb: isTotal ? 'FF059669' : 'FFCBD5E1' } } 
}; 
} 
curRow++; 
}); 
curRow++; 
} 

// Unterschriften einbetten (falls vorhanden) 
const sigs = currentReport.signatures || {}; 
const hasContrSig = Boolean(sigs.contractor && sigs.contractor.includes(',')); 
const hasCustSig = Boolean(sigs.customer && sigs.customer.includes(',')); 

sheet.mergeCells(`A${curRow}:D${curRow}`); 
sheet.getCell(`A${curRow}`).value = `Auftragnehmer: ${sigs.contractorPlaceDate || buildDefaultSignaturePlaceDate('contractor', currentReport)}`; 
sheet.getCell(`A${curRow}`).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } }; 

sheet.mergeCells(`F${curRow}:I${curRow}`); 
sheet.getCell(`F${curRow}`).value = `Auftraggeber: ${sigs.customerPlaceDate || buildDefaultSignaturePlaceDate('customer', currentReport)}`; 
sheet.getCell(`F${curRow}`).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } }; 

const sigImgRow = curRow + 1; 
sheet.getRow(sigImgRow).height = 56; 

if (hasContrSig) { 
try { 
const imgId = workbook.addImage({ base64: sigs.contractor, extension: 'png' }); 
sheet.addImage(imgId, { 
tl: { col: 0.2, row: sigImgRow - 0.9 }, 
ext: { width: 170, height: 55 } 
}); 
} catch (e) {} 
} 
if (hasCustSig) { 
try { 
const imgId = workbook.addImage({ base64: sigs.customer, extension: 'png' }); 
sheet.addImage(imgId, { 
tl: { col: 5.2, row: sigImgRow - 0.9 }, 
ext: { width: 170, height: 55 } 
}); 
} catch (e) {} 
} 

const sigLineRow = sigImgRow + 1; 
sheet.mergeCells(`A${sigLineRow}:D${sigLineRow}`); 
sheet.getCell(`A${sigLineRow}`).value = `Unterschrift ${comp.name || DEFAULT_COMPANY_DATA.name}`; 
sheet.getCell(`A${sigLineRow}`).font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } }; 
sheet.getCell(`A${sigLineRow}`).border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } }; 

sheet.mergeCells(`F${sigLineRow}:I${sigLineRow}`); 
sheet.getCell(`F${sigLineRow}`).value = 'Unterschrift Auftraggeber (Kunde)'; 
sheet.getCell(`F${sigLineRow}`).font = { name: 'Calibri', size: 9, color: { argb: 'FF64748B' } }; 
sheet.getCell(`F${sigLineRow}`).border = { top: { style: 'thin', color: { argb: 'FF94A3B8' } } }; 

// Zweites Arbeitsblatt für Fotodokumentation (falls Fotos vorhanden) 
const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : []; 
if (photos.length > 0) { 
const photoSheet = workbook.addWorksheet('Fotodokumentation', {
pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
}); 
photoSheet.columns = [ 
{ width: 10 }, 
{ width: 42 }, 
{ width: 52 } 
]; 

photoSheet.mergeCells('A1:C1'); 
photoSheet.getCell('A1').value = `FOTODOKUMENTATION – BELEG ${currentReport.id || ''} (${germanDate})`; 
photoSheet.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF1E3A8A' } }; 
photoSheet.getRow(1).height = 24; 

const pHead = photoSheet.getRow(3); 
pHead.height = 22; 
['Nr.', 'Beschreibung & Aufnahmedaten', 'Foto-Nachweis'].forEach((lbl, idx) => { 
const c = pHead.getCell(idx + 1); 
c.value = lbl; 
c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; 
c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; 
c.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'center' : 'left' }; 
}); 

let pRowIdx = 4; 
for (let idx = 0; idx < photos.length; idx++) { 
const photo = photos[idx];
const r = photoSheet.getRow(pRowIdx); 
r.getCell(1).value = `Foto ${idx + 1}`; 
r.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } }; 
r.getCell(1).alignment = { vertical: 'top', horizontal: 'center' }; 

const tagPart = photo.tag ? `[${photo.tag.toUpperCase()}]\n` : ''; 
const metaPart = [photo.timestamp, photo.gpsText ? `GPS: ${photo.gpsText}` : ''].filter(Boolean).join(' • '); 
const descFullText = `${tagPart}${(photo.caption || '').trim() || 'Ohne Beschreibung'}${metaPart ? `\n\n(${metaPart})` : ''}`;
r.getCell(2).value = descFullText; 
r.getCell(2).font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } }; 
r.getCell(2).alignment = { vertical: 'top', wrapText: true }; 

for (let c = 1; c <= 3; c++) { 
r.getCell(c).border = { 
top: { style: 'thin', color: { argb: 'FFCBD5E1' } }, 
bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } }, 
left: { style: 'thin', color: { argb: 'FFCBD5E1' } }, 
right: { style: 'thin', color: { argb: 'FFCBD5E1' } } 
}; 
} 

let imgHeightPt = 165;
const normPhoto = await normalizePhotoForOfficeEmbed(photo);
if (normPhoto && isValidRasterDataUrl(normPhoto.dataUrl)) { 
try { 
const origW = normPhoto.width; 
const origH = normPhoto.height; 
const maxW = 330;
const maxH = 225;
const ratio = Math.min(maxW / origW, maxH / origH);
const targetW = Math.max(40, Math.round(origW * ratio));
const targetH = Math.max(40, Math.round(origH * ratio));
imgHeightPt = Math.ceil(targetH * 0.75) + 24;

const imgId = workbook.addImage({ base64: normPhoto.dataUrl, extension: normPhoto.extension }); 
photoSheet.addImage(imgId, { 
tl: { col: 2.08, row: pRowIdx - 0.92 }, 
ext: { width: targetW, height: targetH } 
}); 
} catch (e) {} 
} 
const textHeightPt = calcWrappedLines(descFullText, 42) * 15 + 16;
r.height = Math.max(80, imgHeightPt, textHeightPt);
pRowIdx++; 
} 
} 

const safeName = (currentReport.kunde || 'Leistungsnachweis') 
.trim() 
.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_') 
.substring(0, 30); 
const filename = `${safeName}_${currentReport.id}_${currentReport.datum || getTodayISO()}.xlsx`; 

const buffer = await workbook.xlsx.writeBuffer(); 
return { buffer, filename }; 
} 

async function exportToExcel() { 
try { 
showToast('Excel-Arbeitsmappe (.xlsx) wird erstellt...', 'info'); 
const result = await createExcelBufferAndFilename(); 
if (!result) { 
showToast('Excel-Modul (.xlsx) ist ohne Internetverbindung nicht im Cache. Bitte Seite einmalig online öffnen oder „Drucken / PDF“ nutzen.', 'error'); 
return; 
} 
const blob = new Blob([result.buffer], { 
type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
}); 
const url = URL.createObjectURL(blob); 
const a = document.createElement('a'); 
a.href = url; 
a.download = result.filename; 
document.body.appendChild(a); 
a.click(); 
document.body.removeChild(a); 
setTimeout(() => URL.revokeObjectURL(url), 1000); 
showToast(`Excel-Datei „${result.filename}“ erstellt.`, 'success'); 
} catch (err) { 
console.error(err); 
showToast('Fehler beim Erstellen der Excel-Datei.', 'error'); 
} 
} 

// ========================================================================= 
// TEILEN / WHATSAPP / E-MAIL / ZWISCHENABLAGE 
// ========================================================================= 
function buildShareSummaryText() { 
const lines = []; 
lines.push(`*LEISTUNGSNACHWEIS ${currentReport.id || ''}*`); 
lines.push(`Datum: ${formatDateGerman(currentReport.datum)}`); 
if (currentReport.kunde) lines.push(`Kunde: ${currentReport.kunde}`); 
if (currentReport.projekt) lines.push(`Projekt: ${currentReport.projekt}`); 
if (currentReport.adresse) lines.push(`Einsatzort: ${currentReport.adresse.replace(/\r?\n/g, ', ')}`); 
lines.push(''); 

let totalMins = 0; 
(currentReport.positionen || []).forEach((pos, idx) => { 
const isPauschale = pos.qualifikation === 'pauschale'; 
const m = isPauschale ? null : calculateNetMinutes(pos); 
if (!isPauschale && m !== null && m > 0) totalMins += m; 
const dur = formatDuration(m); 
const timeInfo = isPauschale 
? ' (Pauschale)' 
: (pos.startzeit && pos.endezeit ? ` (${pos.startzeit}–${pos.endezeit}, ${dur.hhmm})` : (m ? ` (${dur.hhmm})` : '')); 
lines.push(`${idx + 1}. ${pos.taetigkeit || 'Tätigkeit'}${timeInfo}`); 
if (pos.material) lines.push(` Material: ${pos.material}`); 
if (pos.sonstiges) lines.push(` Hinweis: ${pos.sonstiges}`); 
}); 

const totalDur = formatDuration(totalMins); 
lines.push(''); 
lines.push(`*Gesamtzeit: ${totalDur.hhmm} (${totalDur.decimal})*`); 

if (uiPrefs.showPrices) { 
const bill = getReportBillingTotals(currentReport); 
lines.push(`Nettosumme: ${formatEuro(bill.totalNet)}`); 
lines.push(`Bruttosumme (inkl. ${bill.vatRate} % MwSt.): ${formatEuro(bill.totalGross)}`); 
} 

const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : []; 
if (photos.length > 0) { 
lines.push(`Fotodokumentation: ${photos.length} ${photos.length === 1 ? 'Foto' : 'Fotos'} angehängt`); 
} 

return lines.join('\n'); 
} 

function openShareModal(summaryText) { 
openOutputHubModal(true); 
if (summaryText) { 
const textarea = document.getElementById('share-preview-text'); 
if (textarea) textarea.value = summaryText; 
} 
} 

function closeShareModal() { 
closeOutputHubModal(); 
} 

async function shareCurrentReport() { 
closeOutputHubModal();
await ensureCloudPhotosLoadedForExport();
const summaryText = buildShareSummaryText(); 
const shareTitle = `Leistungsnachweis ${currentReport.id || ''} (${formatDateGerman(currentReport.datum)})`; 
const photos = Array.isArray(currentReport.fotos) ? currentReport.fotos : []; 

if (navigator.share) { 
try { 
const filesToShare = []; 

const wordRes = await createWordBufferAndFilename(uiPrefs.wordTimeMode || 'full'); 
if (wordRes) { 
filesToShare.push( 
new File([wordRes.blob], wordRes.filename, { 
type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' 
}) 
); 
} 

const excelRes = await createExcelBufferAndFilename(); 
if (excelRes) { 
filesToShare.push( 
new File([excelRes.buffer], excelRes.filename, { 
type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
}) 
); 
} 

photos.forEach((photo, idx) => { 
if (!photo || !isValidRasterDataUrl(photo.dataUrl)) return;
try {
const blob = dataUrlToBlob(photo.dataUrl); 
const mime = blob.type || 'image/jpeg';
const ext = mime.includes('png') ? 'png' : (mime.includes('webp') ? 'webp' : 'jpg');
filesToShare.push( 
new File([blob], `${currentReport.id || 'Beleg'}_Foto_${idx + 1}.${ext}`, { 
type: mime 
}) 
); 
} catch (e) {}
}); 

if (filesToShare.length > 0 && navigator.canShare && navigator.canShare({ files: filesToShare })) { 
await navigator.share({ 
title: shareTitle, 
text: summaryText, 
files: filesToShare 
}); 
showToast('Leistungsnachweis (Word/Excel & Fotos) geteilt.', 'success'); 
return; 
} 

await navigator.share({ 
title: shareTitle, 
text: summaryText 
}); 
showToast('Leistungsnachweis geteilt.', 'success'); 
return; 
} catch (err) { 
if (err && err.name === 'AbortError') return; 
} 
} 

openShareModal(summaryText); 
} 

