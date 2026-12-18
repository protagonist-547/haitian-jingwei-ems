/** 统一线宽的小尺寸工程图标，独立于操作系统符号字体。 */
const paths={
  pause:'M7 5h3v14H7zM14 5h3v14h-3z',play:'M6 4v16l13-8z',
  home:'M3 10l9-7 9 7v10H3zM9 20v-7h6v7',
  feeding:'M3 4h18l-6 9H9zM12 16v.5M8 20v.5m8-.5v.5',
  oxygen:'M13 15a5 5 0 1 1-10 0 5 5 0 1 1 10 0M21 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  pump:'M18 12a7 7 0 1 1-7-7h9v5h-2 M9 9l5 3-5 3zM5 21h13',
  cleaning:'M5 4h14v16H5zM5 10h14M5 15h14M10 4v16m4-16v16',
  communication:'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  lift:'M3 7h10v10H3zM6 7v10M10 7v10M19 3v18M16 6l3-3 3 3M16 18l3 3 3-3',
  up:'M12 20V4m-7 7 7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',stop:'M5 5h14v14H5z',
  platform:'M4 16v-4l8-4 8 4v4M8 9V5h8v4M12 5V2M2 18q2-2 5 0t5 0 5 0 5 0M2 21q2-2 5 0t5 0 5 0 5 0',
  bolt:'M14 2 4 14h7l-1 8 10-13h-7z',
  hex:'M12 2 21 7v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10',
  fish:'M2 12Q9 2 18 10l4-4-1 6 1 6-4-4Q9 22 2 12zM7 11h.5M11 8l-1-3 5 3M10 9q-2 3 0 6',
  pulse:'M2 13h5l3-9 4 16 3-10 2 3h3',
  expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  collapse:'M3 9h6V3m6 0v6h6m0 6h-6v6M9 21v-6H3',
  top:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  back:'M20 12H4m7-7-7 7 7 7',
  target:'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  waves:'M2 7q2-3 5 0t5 0 5 0 5 0M2 12q2-3 5 0t5 0 5 0 5 0M2 17q2-3 5 0t5 0 5 0 5 0',
  wind:'M2 8h10a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2-4M4 16h10a2.5 2.5 0 1 1-2 4',
  moon:'M20 14.5A9 9 0 0 1 9.5 3.8a9 9 0 1 0 10.5 10.7z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4M18 18l1 1M5 19l1.4-1.4M18 6l1-1',
  alert:'M12 3 2 20h20zM12 9v5m0 3v.25',
  rain:'M5 15a4 4 0 0 1 0-8 6 6 0 0 1 11 0 4 4 0 0 1 2 8M9 13l-2 6m6-5-2 7m6-4-1 3',
  battery:'M2 6h17v12H2zM22 10v4M6 12h4m-2-2v4m5-2h3',
  gauge:'M3 17a10 10 0 1 1 18 0M12 14l5-6M7 9l-1-1m6-2V4M4 14H2M22 14h-2M8 20h8',
  drop:'M12 2C9 7 5 11 5 14a7 7 0 1 0 14 0c0-3-4-7-7-12zM9 14q0 3 3 3',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  tidal:'M12 12a3 3 0 0 1 0-6c4 0 6 6 1 8S3 14 3 9M11 12c1 5 9 6 10-1M12 15q-4 1-4 5',
  camera:'M2 6h13v12H2zM15 10l6-3v10l-6-3',
  repeat:'M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 01-4 4H3',
  chevron:'M9 6l6 6-6 6',
};
export function icon(key){
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+(paths[key]||paths.pulse)+'"/></svg>';
}
export function drawIcons(root=document){
  for(const el of root.querySelectorAll('[data-icon]'))el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));
}
