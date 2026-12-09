import JSZip from 'jszip';

export function buildSummary({ fileName, pageCount, files }) {
  const lines = [
    'Meesho Label Sorter',
    `Source: ${fileName || 'labels.pdf'}`,
    `Labels: ${pageCount}`,
    '',
    'File\tLabels\tVerified',
  ];
  for (const file of files) {
    lines.push([file.name, file.labels, file.verified ? 'yes' : 'no'].join('\t'));
    if (file.error) lines.push(`Error\t${file.error}`);
    for (const section of file.sections || []) {
      lines.push(`  ${section.masterName}\tpages ${section.startPage}-${section.endPage}\t${section.labels}`);
    }
  }
  lines.push('');
  lines.push('Pages were copied from the original PDF. Labels were not redrawn.');
  return lines.join('\n');
}

export async function zipPdfs(files, summary, onProgress) {
  const zip = new JSZip();
  for (const file of files) {
    if (file.bytes) zip.file(file.name, file.bytes);
  }
  zip.file('summary.txt', summary);
  return zip.generateAsync(
    { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } },
    (meta) => onProgress?.(meta.percent || 0),
  );
}
