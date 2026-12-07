// Generates SignSync paper figures 4-9 as SVG.
const fs = require('fs');
const OUT = process.argv[2];

const C = { term: '#e6e6e6', proc: '#ffffff', io: '#dce9f6', dec: '#fff3cd', br: '#dbe9f7', sv: '#fde9c8', user: '#e6e6e6' };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function fig(w, h) {
  const parts = [];
  const api = {
    raw: s => parts.push(s),
    text(x, y, lines, size = 15, extra = '') {
      lines = Array.isArray(lines) ? lines : lines.split('|');
      const lh = size + 4, y0 = y - ((lines.length - 1) * lh) / 2 + size * 0.35;
      lines.forEach((l, i) => parts.push(`<text x="${x}" y="${y0 + i * lh}" font-size="${size}" text-anchor="middle" fill="#111" ${extra}>${esc(l)}</text>`));
    },
    node(shape, x, y, w, h, label, fill) {
      const l = x - w / 2, t = y - h / 2;
      if (shape === 'term') parts.push(`<rect x="${l}" y="${t}" width="${w}" height="${h}" rx="16" fill="${fill || C.term}" stroke="#222" stroke-width="1.4"/>`);
      else if (shape === 'proc') parts.push(`<rect x="${l}" y="${t}" width="${w}" height="${h}" fill="${fill || C.proc}" stroke="#222" stroke-width="1.4"/>`);
      else if (shape === 'io') { const s = 26; parts.push(`<polygon points="${l + s},${t} ${l + w},${t} ${l + w - s},${t + h} ${l},${t + h}" fill="${C.io}" stroke="#222" stroke-width="1.4"/>`); }
      else if (shape === 'dec') parts.push(`<polygon points="${x},${t} ${l + w},${y} ${x},${t + h} ${l},${y}" fill="${C.dec}" stroke="#222" stroke-width="1.4"/>`);
      api.text(x, y, label);
    },
    arrow(pts, label, lx, ly, dashed) {
      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="#222" stroke-width="1.5" ${dashed ? 'stroke-dasharray="7 5"' : ''} marker-end="url(#ah)"/>`);
      if (label) parts.push(`<text x="${lx}" y="${ly}" font-size="14" fill="#111">${esc(label)}</text>`);
    },
    group(x, y, w, h, title, stroke = '#777', fill = 'none', dash = true, size = 16) {
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${fill}" stroke="${stroke}" stroke-width="1.6" ${dash ? 'stroke-dasharray="8 6"' : ''}/>`);
      if (title) parts.push(`<text x="${x + w / 2}" y="${y + 24}" font-size="${size}" text-anchor="middle" fill="#111">${esc(title)}</text>`);
    },
    save(name) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Arial, Helvetica, sans-serif">
<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#222"/></marker></defs>
<rect width="${w}" height="${h}" fill="#fff"/>
${parts.join('\n')}
</svg>`;
      fs.writeFileSync(`${OUT}/${name}.svg`, svg);
      console.log(name, w, h);
    },
  };
  return api;
}

// ---------- Figure 4: Block diagram ----------
{
  const f = fig(1200, 1090);
  f.group(170, 15, 860, 110, 'Users');
  f.node('proc', 310, 78, 190, 52, 'FSL user|(signer)', C.user);
  f.node('proc', 870, 78, 190, 52, 'Hearing user|(speaker)', C.user);
  f.group(170, 150, 860, 95, 'Input devices');
  f.node('proc', 310, 205, 160, 44, 'Webcam');
  f.node('proc', 870, 205, 160, 44, 'Microphone');
  f.arrow([[310, 104], [310, 181]], 'signs', 320, 145);
  f.arrow([[870, 104], [870, 181]], 'speaks', 880, 145);

  f.group(30, 270, 1140, 650, 'SignSync on the desktop computer (runs offline)', '#1f4e79', '#f5f8fc', false, 18);
  // legend
  f.raw(`<rect x="50" y="300" width="22" height="16" fill="${C.br}" stroke="#222"/><text x="80" y="313" font-size="14">Runs in the web browser</text>`);
  f.raw(`<rect x="50" y="324" width="22" height="16" fill="${C.sv}" stroke="#222"/><text x="80" y="337" font-size="14">Runs on the local server</text>`);

  f.group(70, 355, 480, 450, 'Sign-to-speech', '#777', 'none', false);
  f.group(650, 355, 480, 450, 'Speech-to-sign', '#777', 'none', false);
  // left lane
  f.node('proc', 310, 420, 300, 52, 'Hand and pose|landmark extraction', C.br);
  f.node('proc', 310, 505, 300, 52, 'Feature extraction and|40-step windowing', C.sv);
  f.node('proc', 310, 595, 300, 66, 'Recognition models|(100 signs, A–Z,|12 pronouns)', C.sv);
  f.node('proc', 310, 685, 300, 52, 'Acceptance filter|(confidence + speed)', C.br);
  f.node('proc', 310, 765, 300, 52, 'Caption and|text-to-speech', C.br);
  f.arrow([[310, 227], [310, 392]]);
  f.arrow([[310, 446], [310, 477]]);
  f.arrow([[310, 531], [310, 560]]);
  f.arrow([[310, 628], [310, 657]]);
  f.arrow([[310, 711], [310, 737]]);
  // right lane
  f.node('proc', 890, 420, 300, 52, 'Offline speech recognition', C.sv);
  f.node('proc', 890, 505, 300, 52, 'Text normalization', C.sv);
  f.node('proc', 890, 590, 300, 52, 'Word-to-sign mapping|(sign library)', C.sv);
  f.node('proc', 890, 675, 300, 52, 'FSL avatar animation|(3D mannequin)', C.br);
  f.arrow([[870, 227], [880, 392]]);
  f.arrow([[890, 446], [890, 477]]);
  f.arrow([[890, 531], [890, 562]]);
  f.arrow([[890, 616], [890, 647]]);
  // session manager
  f.node('proc', 640, 865, 420, 52, 'Session manager|(saves History and Settings to SQLite)', '#fff3cd');
  f.arrow([[400, 791], [520, 837]], null, 0, 0, true);
  f.arrow([[860, 701], [760, 837]], null, 0, 0, true);

  f.group(170, 950, 860, 125, 'Output devices');
  f.node('proc', 300, 1030, 230, 52, 'Speaker|(spoken captions)');
  f.node('proc', 820, 1030, 300, 52, 'Monitor (captions for hearing|user, avatar for FSL user)');
  f.arrow([[250, 791], [250, 1002]]);
  f.arrow([[340, 791], [340, 935], [760, 935], [760, 1002]]);
  f.arrow([[1040, 675], [1150, 675], [1150, 940], [880, 940], [880, 1002]]);
  f.save('figure4-block-diagram');
}

// ---------- Figure 5: Overall session ----------
{
  const f = fig(800, 1010);
  const X = 400;
  f.node('term', X, 40, 120, 44, 'Start');
  f.node('proc', X, 120, 300, 44, 'Open SignSync dashboard');
  f.node('io', X, 200, 300, 48, 'Click Start conversation');
  f.node('proc', X, 285, 300, 56, 'Check camera, microphone,|and speaker');
  f.node('dec', X, 385, 260, 84, 'All required|devices available?');
  f.node('proc', 660, 385, 200, 56, 'Allow access and|recheck devices');
  f.node('proc', X, 485, 260, 44, 'Begin conversation');
  f.node('proc', X, 570, 340, 56, 'Run sign-to-speech and|speech-to-sign together');
  f.node('dec', X, 670, 200, 70, 'End session?');
  f.node('dec', X, 780, 300, 84, 'Save conversations|automatically on?');
  f.node('proc', 210, 885, 260, 56, 'Save session to History|(local database)');
  f.node('proc', 590, 885, 220, 44, 'Discard session data');
  f.node('term', X, 970, 120, 44, 'End');
  f.arrow([[X, 62], [X, 96]]);
  f.arrow([[X, 142], [X, 174]]);
  f.arrow([[X, 224], [X, 255]]);
  f.arrow([[X, 313], [X, 341]]);
  f.arrow([[530, 385], [558, 385]], 'No', 535, 375);
  f.arrow([[660, 357], [660, 285], [552, 285]]);
  f.arrow([[X, 427], [X, 461]], 'Yes', X + 8, 450);
  f.arrow([[X, 507], [X, 540]]);
  f.arrow([[X, 598], [X, 633]]);
  f.arrow([[300, 670], [170, 670], [170, 570], [228, 570]], 'No', 235, 660);
  f.arrow([[X, 705], [X, 736]], 'Yes', X + 8, 727);
  f.arrow([[325, 801], [235, 855]], 'Yes', 250, 822);
  f.arrow([[475, 801], [565, 861]], 'No', 530, 822);
  f.arrow([[210, 913], [350, 952]]);
  f.arrow([[590, 907], [450, 952]]);
  f.save('figure5-session-flow');
}

// ---------- Figure 6: Sign-to-speech ----------
{
  const f = fig(920, 1580);
  const X = 420, CH = 870;
  f.node('term', X, 35, 120, 44, 'Start');
  f.node('proc', X, 110, 260, 44, 'Capture webcam frame');
  f.node('proc', X, 190, 300, 56, 'Detect hand and pose|landmarks in the browser');
  f.node('dec', X, 290, 190, 80, 'Hand|detected?');
  f.node('proc', 700, 290, 230, 56, 'Treat as idle;|no prediction');
  f.node('proc', X, 390, 320, 44, 'Add landmarks to the 40-step window');
  f.node('dec', X, 480, 250, 84, '150 ms since the|last prediction?');
  f.node('proc', X, 585, 320, 56, 'Send window to the local|recognition server');
  f.node('proc', X, 670, 340, 56, 'Extract features and classify|(signs, letters, pronouns)');
  f.node('dec', X, 775, 320, 90, 'Confidence ≥ minimum|confidence (default 75%)?');
  f.node('dec', X, 900, 340, 90, 'Same sign for the acceptance|speed (default 300 ms)?');
  f.node('proc', X, 1005, 300, 44, 'Confirm sign as a new segment');
  f.node('io', X, 1085, 320, 52, 'Show caption on the|conversation timeline');
  f.node('dec', X, 1185, 210, 80, 'Speech|output on?');
  f.node('io', X, 1285, 320, 52, 'Speak caption with|text-to-speech');
  f.node('proc', X, 1375, 300, 52, 'Log sign, confidence,|and time to the session');
  f.node('dec', X, 1470, 180, 76, 'Session|ended?');
  f.node('term', X, 1550, 120, 44, 'End');
  f.arrow([[X, 57], [X, 88]]);
  f.arrow([[X, 132], [X, 162]]);
  f.arrow([[X, 218], [X, 250]]);
  f.arrow([[515, 290], [585, 290]], 'No', 535, 280);
  f.arrow([[700, 262], [700, 110], [552, 110]]);
  f.arrow([[X, 330], [X, 368]], 'Yes', X + 8, 355);
  f.arrow([[X, 412], [X, 438]]);
  f.arrow([[545, 480], [CH, 480]], 'No', 560, 470);
  f.arrow([[X, 522], [X, 557]], 'Yes', X + 8, 545);
  f.arrow([[X, 613], [X, 642]]);
  f.arrow([[X, 698], [X, 730]]);
  f.arrow([[580, 775], [CH, 775]], 'No: reset agreement', 600, 765);
  f.arrow([[X, 820], [X, 855]], 'Yes', X + 8, 843);
  f.arrow([[590, 900], [CH, 900]], 'No', 610, 890);
  f.arrow([[X, 945], [X, 983]], 'Yes', X + 8, 968);
  f.arrow([[X, 1027], [X, 1059]]);
  f.arrow([[X, 1111], [X, 1145]]);
  f.arrow([[X, 1225], [X, 1259]], 'Yes', X + 8, 1247);
  f.arrow([[315, 1185], [170, 1185], [170, 1375], [268, 1375]], 'No', 230, 1175);
  f.arrow([[X, 1311], [X, 1349]]);
  f.arrow([[X, 1401], [X, 1432]]);
  f.arrow([[510, 1470], [CH, 1470]], 'No', 530, 1460);
  f.raw(`<path d="M${CH},1470 L${CH},70 L470,70 L470,86" fill="none" stroke="#222" stroke-width="1.5" marker-end="url(#ah)"/>`);
  f.arrow([[X, 1508], [X, 1528]], 'Yes', X + 8, 1522);
  f.save('figure6-sign-to-speech');
}

// ---------- Figure 7: Speech-to-sign ----------
{
  const f = fig(920, 1270);
  const X = 380, CH = 870;
  f.node('term', X, 35, 120, 44, 'Start');
  f.node('proc', X, 110, 260, 44, 'Capture microphone audio');
  f.node('proc', X, 190, 300, 56, 'Send audio to the local|recognition server');
  f.node('proc', X, 275, 320, 56, 'Convert speech to text with|offline speech recognition');
  f.node('dec', X, 375, 200, 80, 'Transcript|returned?');
  f.node('proc', 680, 375, 220, 56, 'Show not understood;|listen again');
  f.node('io', X, 475, 300, 52, 'Display transcript|on timeline');
  f.node('proc', X, 565, 340, 56, 'Normalize text (lowercase,|remove punctuation, split words)');
  f.node('dec', X, 670, 270, 84, 'Word or phrase in|sign library?');
  f.node('proc', X, 775, 280, 56, 'Retrieve matching|avatar animation(s)');
  f.node('io', 680, 775, 250, 52, 'Show as text only|(no sign available)');
  f.node('proc', X, 860, 260, 44, 'Queue animations in order');
  f.node('io', X, 945, 300, 52, 'Play avatar at the set|signing speed');
  f.node('proc', 540, 1045, 280, 52, 'Log translation and time|to the session');
  f.node('dec', 540, 1140, 180, 76, 'Session|ended?');
  f.node('term', 540, 1230, 120, 44, 'End');
  f.arrow([[X, 57], [X, 88]]);
  f.arrow([[X, 132], [X, 162]]);
  f.arrow([[X, 218], [X, 247]]);
  f.arrow([[X, 303], [X, 335]]);
  f.arrow([[480, 375], [570, 375]], 'No', 505, 365);
  f.arrow([[680, 347], [680, 110], [512, 110]]);
  f.arrow([[X, 415], [X, 449]], 'Yes', X + 8, 437);
  f.arrow([[X, 501], [X, 537]]);
  f.arrow([[X, 593], [X, 628]]);
  f.arrow([[X, 712], [X, 747]], 'Yes', X + 8, 735);
  f.arrow([[515, 670], [680, 670], [680, 749]], 'No', 590, 660);
  f.arrow([[X, 803], [X, 838]]);
  f.arrow([[X, 882], [X, 919]]);
  f.arrow([[X, 971], [480, 1019]]);
  f.arrow([[680, 801], [620, 1019]]);
  f.arrow([[540, 1071], [540, 1102]]);
  f.arrow([[630, 1140], [CH, 1140]], 'No', 650, 1130);
  f.raw(`<path d="M${CH},1140 L${CH},70 L440,70 L440,86" fill="none" stroke="#222" stroke-width="1.5" marker-end="url(#ah)"/>`);
  f.arrow([[540, 1178], [540, 1208]], 'Yes', 548, 1199);
  f.save('figure7-speech-to-sign');
}

// ---------- Figure 8: Dataset collection ----------
{
  const f = fig(900, 1170);
  const X = 400;
  f.node('term', X, 35, 120, 44, 'Start');
  f.node('proc', X, 110, 260, 44, 'Open Dataset Collector');
  f.node('io', X, 195, 380, 58, 'Select sign label (e.g., HELLO)|or open Rest and Idle tab');
  f.node('io', X, 290, 330, 58, 'Choose source:|camera or upload videos');
  f.node('io', X, 385, 340, 58, 'Set start delay, duration,|and a batch of 20 takes');
  f.node('proc', X, 475, 250, 44, 'Record take or load clip');
  f.node('proc', X, 550, 170, 44, 'Review take');
  f.node('dec', X, 640, 190, 80, 'Take|acceptable?');
  f.node('proc', 160, 745, 230, 44, 'Discard and re-record');
  f.node('proc', 520, 745, 280, 56, 'Save landmark sample with|label to browser storage');
  f.node('dec', 520, 850, 250, 84, 'Enough samples|for all labels?');
  f.node('proc', 520, 955, 300, 52, 'Export samples as a|ZIP file');
  f.node('proc', 520, 1040, 330, 56, 'Check quality rules and add approved|samples to the training manifest');
  f.node('term', 520, 1125, 120, 44, 'End');
  f.arrow([[X, 57], [X, 88]]);
  f.arrow([[X, 132], [X, 166]]);
  f.arrow([[X, 224], [X, 261]]);
  f.arrow([[X, 319], [X, 356]]);
  f.arrow([[X, 414], [X, 453]]);
  f.arrow([[X, 497], [X, 528]]);
  f.arrow([[X, 572], [X, 600]]);
  f.arrow([[350, 661], [215, 723]], 'No', 265, 680);
  f.arrow([[160, 723], [160, 475], [273, 475]]);
  f.arrow([[450, 661], [505, 717]], 'Yes', 487, 683);
  f.arrow([[520, 773], [520, 808]]);
  f.arrow([[645, 850], [800, 850], [800, 195], [585, 195]], 'No', 665, 840);
  f.arrow([[520, 892], [520, 929]], 'Yes', 528, 915);
  f.arrow([[520, 981], [520, 1012]]);
  f.arrow([[520, 1068], [520, 1103]]);
  f.save('figure8-dataset-collection');
}

// ---------- Figure 9: Model training and deployment ----------
{
  const f = fig(900, 1190);
  const X = 380;
  f.node('term', X, 35, 120, 44, 'Start');
  f.node('proc', X, 110, 320, 56, 'Load approved samples from|the training manifest');
  f.node('proc', X, 195, 340, 56, 'Convert landmarks to 40-step|feature sequences');
  f.node('proc', X, 275, 280, 44, 'Augment training samples');
  f.node('proc', X, 355, 360, 56, 'Split into folds by signer or|recording round');
  f.node('proc', X, 440, 320, 44, 'Train the model on the other folds');
  f.node('proc', X, 515, 320, 44, 'Evaluate on the held-out fold');
  f.node('dec', X, 605, 200, 76, 'All folds|done?');
  f.node('dec', X, 710, 230, 84, 'Meets target|accuracy?');
  f.node('proc', 690, 710, 250, 56, 'Adjust features or model,|or collect more samples');
  f.node('proc', X, 815, 360, 56, 'Choose the confidence threshold|from held-out predictions');
  f.node('proc', X, 900, 340, 44, 'Train the final model on all samples');
  f.node('proc', X, 980, 340, 56, 'Validate in Recognition Lab|with replayed videos');
  f.node('proc', X, 1065, 340, 56, 'Deploy model files to the|local recognition server');
  f.node('term', X, 1150, 120, 44, 'End');
  f.arrow([[X, 57], [X, 82]]);
  f.arrow([[X, 138], [X, 167]]);
  f.arrow([[X, 223], [X, 253]]);
  f.arrow([[X, 297], [X, 327]]);
  f.arrow([[X, 383], [X, 418]]);
  f.arrow([[X, 462], [X, 493]]);
  f.arrow([[X, 537], [X, 567]]);
  f.arrow([[280, 605], [150, 605], [150, 440], [218, 440]], 'No', 215, 595);
  f.arrow([[X, 643], [X, 668]], 'Yes', X + 8, 660);
  f.arrow([[495, 710], [565, 710]], 'No', 510, 700);
  f.arrow([[690, 682], [690, 110], [542, 110]]);
  f.arrow([[X, 752], [X, 787]], 'Yes', X + 8, 775);
  f.arrow([[X, 843], [X, 878]]);
  f.arrow([[X, 922], [X, 952]]);
  f.arrow([[X, 1008], [X, 1037]]);
  f.arrow([[X, 1093], [X, 1128]]);
  f.save('figure9-model-training');
}
