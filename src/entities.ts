// HTML 4 character names grouped by Unicode code point (Python stdlib html.entities).
const names = new Map<string, string>();
function group(start: number, words: string) {
  words.split(" ").forEach((word, i) => names.set(word, String.fromCodePoint(start + i)));
}
group(9, "Tab NewLine");
group(33, "excl quot num");
group(37, "percnt amp apos lpar rpar");
group(44, "comma");
group(46, "period sol");
group(58, "colon semi lt equals gt");
group(64, "commat");
group(92, "bsol");
group(160, "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr");
group(176, "deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest");
group(192, "Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml");
group(208, "ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig");
group(224, "agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml");
group(240, "eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml");
group(338, "OElig oelig");
group(352, "Scaron scaron");
group(376, "Yuml");
group(402, "fnof");
group(710, "circ");
group(732, "tilde");
group(913, "Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi");
group(929, "Rho");
group(931, "Sigma Tau Upsilon Phi Chi Psi Omega");
group(945, "alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi");
group(961, "rho sigmaf sigma tau upsilon phi chi psi omega");
group(977, "thetasym upsih");
group(982, "piv");
group(8194, "ensp emsp");
group(8201, "thinsp");
group(8204, "zwnj zwj lrm rlm");
group(8211, "ndash mdash");
group(8216, "lsquo rsquo sbquo");
group(8220, "ldquo rdquo bdquo");
group(8224, "dagger Dagger bull");
group(8230, "hellip");
group(8240, "permil");
group(8242, "prime Prime");
group(8249, "lsaquo rsaquo");
group(8254, "oline");
group(8260, "frasl");
group(8364, "euro");
group(8465, "image");
group(8472, "weierp");
group(8476, "real");
group(8482, "trade");
group(8501, "alefsym");
group(8592, "larr uarr rarr darr harr");
group(8629, "crarr");
group(8656, "lArr uArr rArr dArr hArr");
group(8704, "forall");
group(8706, "part exist");
group(8709, "empty");
group(8711, "nabla isin notin");
group(8715, "ni");
group(8719, "prod");
group(8721, "sum minus");
group(8727, "lowast");
group(8730, "radic");
group(8733, "prop infin");
group(8736, "ang");
group(8743, "and or cap cup int");
group(8756, "there4");
group(8764, "sim");
group(8773, "cong");
group(8776, "asymp");
group(8800, "ne equiv");
group(8804, "le ge");
group(8834, "sub sup nsub");
group(8838, "sube supe");
group(8853, "oplus");
group(8855, "otimes");
group(8869, "perp");
group(8901, "sdot");
group(8968, "lceil rceil lfloor rfloor");
group(9001, "lang rang");
group(9674, "loz");
group(9824, "spades");
group(9827, "clubs");
group(9829, "hearts diams");
for (const key of ["lt", "gt", "amp", "quot", "copy", "reg"]) {
  names.set(key.toUpperCase(), names.get(key)!);
}

// A replacement is never scanned again. Limit intermediate allocations on huge runs.
export function decode(text: string): string {
  if (!text.includes("&")) return text;
  const ref = /&#(?:[xX][0-9a-fA-F]+|[0-9]+);?|&[a-zA-Z][a-zA-Z0-9]{0,30};/g;
  let start = 0, chunk = "";
  const chunks: string[] = [];
  for (let match; (match = ref.exec(text));) {
    const word = match[0];
    chunk += text.slice(start, match.index);
    if (word[1] === "#") {
      const hex = word[2]?.toLowerCase() === "x";
      const cp = parseInt(word.slice(hex ? 3 : 2), hex ? 16 : 10);
      chunk += String.fromCodePoint(!cp || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? 0xfffd : cp);
    } else chunk += names.get(word.slice(1, -1)) ?? word;
    start = ref.lastIndex;
    if (chunk.length > 8192) { chunks.push(chunk); chunk = ""; }
  }
  return chunks.join("") + chunk + text.slice(start);
}
