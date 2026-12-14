/* Frutivia — doações Pix (gerado 100% no navegador, sem dependências).
 *
 * BR Code (EMVCo / padrão Pix do Banco Central): payload estático com a
 * chave e-mail fornecida por Athrio para doações, recebedor ANDREW LIMA,
 * cidade BRASILIA, identificador (txid) FRUTIVIA e CRC16-CCITT-FALSE.
 * Valor livre = sem campo 54; valores fixos = campo 54 "5.00" etc.
 *
 * O QR é desenhado aqui mesmo (modo byte, correção de erro M, versões
 * 1–10 escolhidas pelo tamanho) — nenhum serviço externo, nenhuma imagem
 * pronta: trocar o valor regenera código e QR na hora.
 */
(function () {
"use strict";

var PIX_KEY = "athrioromagna@gmail.com";
var RECEIVER = "ANDREW LIMA";
var CITY = "BRASILIA";
var TXID = "FRUTIVIA";
var AMOUNTS = [null, 5, 10, 25, 50]; /* null = valor livre */

/* ---------- BR Code ---------- */
function tlv(id, value) {
  var len = String(value.length);
  if (len.length < 2) len = "0" + len;
  return id + len + value;
}
function crc16(str) { /* CRC-16/CCITT-FALSE: poli 0x1021, init 0xFFFF */
  var crc = 0xFFFF;
  for (var i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (var b = 0; b < 8; b++)
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  var hex = crc.toString(16).toUpperCase();
  while (hex.length < 4) hex = "0" + hex;
  return hex;
}
function pixPayload(amount) {
  var mai = tlv("00", "BR.GOV.BCB.PIX") + tlv("01", PIX_KEY);
  var p = tlv("00", "01") + tlv("26", mai) + tlv("52", "0000") +
          tlv("53", "986"); /* 986 = BRL */
  if (amount != null) p += tlv("54", amount.toFixed(2));
  p += tlv("58", "BR") + tlv("59", RECEIVER) + tlv("60", CITY) +
       tlv("62", tlv("05", TXID)) + "6304";
  return p + crc16(p);
}

/* ---------- QR Code (byte mode, ECC M, versões 1–10) ---------- */
/* Por versão: [codewords totais, EC por bloco, [[nº blocos, dados/bloco],...],
   centros de alinhamento, bits restantes]. Tabela do padrão ISO/IEC 18004. */
var QR_TABLE = [
  null,
  [26, 10, [[1, 16]], [], 0],
  [44, 16, [[1, 28]], [6, 18], 7],
  [70, 26, [[1, 44]], [6, 22], 7],
  [100, 18, [[2, 32]], [6, 26], 7],
  [134, 24, [[2, 43]], [6, 30], 7],
  [172, 16, [[4, 27]], [6, 34], 7],
  [196, 18, [[4, 31]], [6, 22, 38], 0],
  [242, 22, [[2, 38], [2, 39]], [6, 24, 42], 0],
  [292, 22, [[3, 36], [2, 37]], [6, 26, 46], 0],
  [346, 26, [[4, 43], [1, 44]], [6, 28, 50], 0]
];
function dataCapacity(version) {
  var g = QR_TABLE[version][2], n = 0;
  for (var i = 0; i < g.length; i++) n += g[i][0] * g[i][1];
  return n;
}
/* GF(256) com polinômio primitivo 0x11D, gerador 2. */
var GF_EXP = [], GF_LOG = [];
(function () {
  var x = 1;
  for (var i = 0; i < 255; i++) {
    GF_EXP[i] = x; GF_LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11D;
  }
  for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
})();
function gfMul(a, b) { return (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0; }
function rsDivisor(degree) {
  var result = [];
  for (var i = 0; i < degree - 1; i++) result.push(0);
  result.push(1);
  var root = 1;
  for (var k = 0; k < degree; k++) {
    for (var j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 2);
  }
  return result;
}
function rsRemainder(data, divisor) {
  var result = divisor.map(function () { return 0; });
  for (var i = 0; i < data.length; i++) {
    var factor = data[i] ^ result.shift();
    result.push(0);
    for (var j = 0; j < divisor.length; j++)
      result[j] ^= gfMul(divisor[j], factor);
  }
  return result;
}
function qrCodewords(text, version) {
  var bytes = [];
  for (var i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 0xFF);
  var bits = [];
  function pushBits(val, len) {
    for (var k = len - 1; k >= 0; k--) bits.push((val >>> k) & 1);
  }
  pushBits(0x4, 4);                              /* modo byte */
  pushBits(bytes.length, version <= 9 ? 8 : 16); /* comprimento */
  bytes.forEach(function (b) { pushBits(b, 8); });
  var capBits = dataCapacity(version) * 8;
  pushBits(0, Math.min(4, capBits - bits.length)); /* terminador */
  while (bits.length % 8) bits.push(0);
  for (var pad = 0xEC; bits.length < capBits; pad ^= 0xEC ^ 0x11)
    pushBits(pad, 8);
  var data = [];
  for (var d = 0; d < bits.length; d += 8) {
    var byte = 0;
    for (var k2 = 0; k2 < 8; k2++) byte = (byte << 1) | bits[d + k2];
    data.push(byte);
  }
  /* Divide em blocos, calcula EC e intercala (dados, depois EC). */
  var ecLen = QR_TABLE[version][1], groups = QR_TABLE[version][2];
  var divisor = rsDivisor(ecLen), blocks = [], pos = 0, maxData = 0;
  groups.forEach(function (g) {
    for (var n = 0; n < g[0]; n++) {
      var block = data.slice(pos, pos + g[1]); pos += g[1];
      blocks.push({ data: block, ec: rsRemainder(block, divisor) });
      if (g[1] > maxData) maxData = g[1];
    }
  });
  var out = [];
  for (var c = 0; c < maxData; c++)
    blocks.forEach(function (bl) { if (c < bl.data.length) out.push(bl.data[c]); });
  for (var e = 0; e < ecLen; e++)
    blocks.forEach(function (bl) { out.push(bl.ec[e]); });
  return out;
}
function qrMatrix(text) {
  var version = 1;
  while (version <= 10 &&
         (4 + (version <= 9 ? 8 : 16) + text.length * 8) > dataCapacity(version) * 8)
    version++;
  if (version > 10) throw new Error("texto longo demais para o QR");
  var size = version * 4 + 17;
  var mod = [], fn = [];
  for (var y = 0; y < size; y++) {
    mod.push(new Array(size).fill(false));
    fn.push(new Array(size).fill(false));
  }
  function set(x, y, dark) {
    if (0 <= x && x < size && 0 <= y && y < size) { mod[y][x] = dark; fn[y][x] = true; }
  }
  /* Temporização + buscadores (finders) com separadores. */
  for (var i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  function finder(cx, cy) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var dist = Math.max(Math.abs(dx), Math.abs(dy));
      set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  /* Alinhamento. */
  var centers = QR_TABLE[version][3];
  centers.forEach(function (cy) { centers.forEach(function (cx) {
    if ((cx === centers[0] && cy === centers[0]) ||
        (cx === centers[0] && cy === centers[centers.length - 1]) ||
        (cx === centers[centers.length - 1] && cy === centers[0])) return;
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++)
      set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }); });
  /* Reserva formato/versão (preenchidos depois da máscara). */
  for (var f = 0; f < 9; f++) { set(8, f, true); set(f, 8, true); }
  for (var f2 = 0; f2 < 8; f2++) { set(size - 1 - f2, 8, true); set(8, size - 1 - f2, true); }
  set(8, size - 8, true); /* módulo escuro */
  if (version >= 7)
    for (var v = 0; v < 18; v++) {
      set(size - 11 + v % 3, Math.floor(v / 3), true);
      set(Math.floor(v / 3), size - 11 + v % 3, true);
    }
  /* Dados em zigue-zague, da direita p/ esquerda, pulando a coluna 6. */
  var codewords = qrCodewords(text, version);
  var allBits = [];
  codewords.forEach(function (cw) {
    for (var k = 7; k >= 0; k--) allBits.push((cw >>> k) & 1);
  });
  for (var r = 0; r < QR_TABLE[version][4]; r++) allBits.push(0);
  var bitIdx = 0;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (var vert = 0; vert < size; vert++) {
      for (var j = 0; j < 2; j++) {
        var x = right - j;
        var upward = ((right + 1) & 2) === 0;
        var yy = upward ? size - 1 - vert : vert;
        if (!fn[yy][x] && bitIdx < allBits.length)
          mod[yy][x] = allBits[bitIdx++] === 1;
      }
    }
  }
  /* Máscara: testa as 8 e fica com a de menor penalidade (regras do padrão). */
  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  }
  function drawFormat(mask) {
    var data = mask; /* ECC M = 00 nos 2 bits altos */
    var rem = data;
    for (var i2 = 0; i2 < 10; i2++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits15 = ((data << 10) | rem) ^ 0x5412;
    function bit(i3) { return ((bits15 >>> i3) & 1) !== 0; }
    for (var i4 = 0; i4 <= 5; i4++) set(8, i4, bit(i4));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (var i5 = 9; i5 < 15; i5++) set(14 - i5, 8, bit(i5));
    for (var i6 = 0; i6 < 8; i6++) set(size - 1 - i6, 8, bit(i6));
    for (var i7 = 8; i7 < 15; i7++) set(8, size - 15 + i7, bit(i7));
    set(8, size - 8, true);
    if (version >= 7) {
      var vrem = version;
      for (var i8 = 0; i8 < 12; i8++) vrem = (vrem << 1) ^ ((vrem >>> 11) * 0x1F25);
      var vbits = (version << 12) | vrem;
      for (var i9 = 0; i9 < 18; i9++) {
        var dark = ((vbits >>> i9) & 1) !== 0;
        set(size - 11 + i9 % 3, Math.floor(i9 / 3), dark);
        set(Math.floor(i9 / 3), size - 11 + i9 % 3, dark);
      }
    }
  }
  function penalty() {
    var score = 0, x, y, run, color, dark = 0;
    function linePenalty(get) {
      var s = 0, runColor = get(0), runLen = 1, hist = [0, 0, 0, 0, 0, 0, 0];
      function addHist(len) {
        if (hist[0] === 0) len += size; /* borda conta como clara */
        hist.pop(); hist.unshift(len);
      }
      function countPatterns() {
        var n = hist[1], core = n > 0 && hist[2] === n && hist[3] === n * 3 &&
                 hist[4] === n && hist[5] === n;
        return (core && hist[0] >= n * 4 && hist[6] >= n ? 1 : 0) +
               (core && hist[6] >= n * 4 && hist[0] >= n ? 1 : 0);
      }
      for (var i10 = 1; i10 < size; i10++) {
        if (get(i10) === runColor) runLen++;
        else {
          addHist(runLen);
          if (!runColor) s += countPatterns() * 40;
          if (runLen >= 5) s += runLen - 2;
          runColor = get(i10); runLen = 1;
        }
      }
      if (runLen >= 5) s += runLen - 2;
      addHist(runLen);
      if (!runColor) s += countPatterns() * 40;
      return s;
    }
    for (y = 0; y < size; y++) score += linePenalty(function (x2) { return mod[y][x2]; });
    for (x = 0; x < size; x++) score += linePenalty((function (x3) {
      return function (y2) { return mod[y2][x3]; };
    })(x));
    for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++)
      if (mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] &&
          mod[y][x] === mod[y + 1][x + 1]) score += 3;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (mod[y][x]) dark++;
    var total = size * size;
    var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    if (k > 0) score += k * 10;
    return score;
  }
  var bestMask = 0, bestScore = Infinity;
  for (var mask = 0; mask < 8; mask++) {
    for (var my = 0; my < size; my++) for (var mx = 0; mx < size; mx++)
      if (!fn[my][mx] && maskBit(mask, mx, my)) mod[my][mx] = !mod[my][mx];
    drawFormat(mask);
    var score = penalty();
    if (score < bestScore) { bestScore = score; bestMask = mask; }
    for (var uy = 0; uy < size; uy++) for (var ux = 0; ux < size; ux++)
      if (!fn[uy][ux] && maskBit(mask, ux, uy)) mod[uy][ux] = !mod[uy][ux];
  }
  for (var fy = 0; fy < size; fy++) for (var fx = 0; fx < size; fx++)
    if (!fn[fy][fx] && maskBit(bestMask, fx, fy)) mod[fy][fx] = !mod[fy][fx];
  drawFormat(bestMask);
  return { version: version, size: size, modules: mod };
}
function qrSvg(text) {
  var qr = qrMatrix(text), quiet = 4, dim = qr.size + quiet * 2, path = "";
  for (var y = 0; y < qr.size; y++) {
    var x = 0;
    while (x < qr.size) {
      if (!qr.modules[y][x]) { x++; continue; }
      var x0 = x;
      while (x < qr.size && qr.modules[y][x]) x++;
      path += "M" + (x0 + quiet) + " " + (y + quiet) + "h" + (x - x0) + "v1h-" + (x - x0) + "z";
    }
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + " " + dim +
    '" role="img" aria-label="QR Code Pix" shape-rendering="crispEdges">' +
    '<rect width="' + dim + '" height="' + dim + '" fill="#fff"/>' +
    '<path d="' + path + '" fill="#07304a"/></svg>';
}

/* ---------- Interface ---------- */
function copiedText() {
  var i18n = (typeof window !== "undefined") && window.FrutiviaI18n;
  if (i18n && i18n.textFor)
    return i18n.textFor(document.documentElement.lang || "pt-BR", "donateCopied");
  return "Copiado! ✓";
}
function copyText(text, statusEl) {
  function done() {
    if (statusEl) {
      statusEl.textContent = copiedText();
      setTimeout(function () { statusEl.textContent = ""; }, 3000);
    }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, function () { fallback(); });
  } else fallback();
  function fallback() {
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { /* usuário copia à mão */ }
    document.body.removeChild(ta);
  }
}
function init() {
  var section = document.getElementById("doar");
  if (!section) return;
  var qrBox = document.getElementById("pix-qr");
  var codeEl = document.getElementById("pix-code");
  var keyEl = document.getElementById("pix-key");
  var statusEl = document.getElementById("pix-status");
  var buttons = section.querySelectorAll("[data-amount]");
  var current = pixPayload(null);
  function render(amount) {
    current = pixPayload(amount);
    qrBox.innerHTML = qrSvg(current);
    codeEl.value = current;
    buttons.forEach(function (btn) {
      var val = btn.getAttribute("data-amount");
      var active = (val === "" && amount == null) ||
                   (val !== "" && Number(val) === amount);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.classList.toggle("active", active);
    });
  }
  buttons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var val = btn.getAttribute("data-amount");
      render(val === "" ? null : Number(val));
    });
  });
  document.getElementById("pix-copy-code").addEventListener("click", function () {
    copyText(current, statusEl);
  });
  document.getElementById("pix-copy-key").addEventListener("click", function () {
    copyText(PIX_KEY, statusEl);
  });
  keyEl.textContent = PIX_KEY;
  render(null);
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init);
  else init();
}
/* Export p/ teste em Node (não afeta o navegador). */
if (typeof module !== "undefined" && module.exports) {
  module.exports = { PIX_KEY: PIX_KEY, AMOUNTS: AMOUNTS, crc16: crc16,
    pixPayload: pixPayload, qrMatrix: qrMatrix, qrSvg: qrSvg,
    dataCapacity: dataCapacity };
}
})();
