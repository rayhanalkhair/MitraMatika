// What a generation prompt says about figures (D-052, D-053). The model sends data; code draws it.
export const FIGURE_RULES_VERSION = "figure-rules.id@4";

// The prompts forbid field names outside their JSON example, so the rules say this one is allowed.
export const FIGURE_RULES = `- Gambar: field "figure" (data, bukan SVG) boleh ditambahkan walau tidak ada di contoh JSON.
  Beri pada soal geometri (Pythagoras, segitiga, segiempat, lingkaran, sudut, bangun ruang) yang
  menyebut ukuran bangunnya, atau bila gambar memperjelas; sebut di stem_md ("Perhatikan gambar
  berikut."). Setiap angka pada label HARUS tertulis juga di stem_md, jawaban, atau
  verification_claims. Label tanpa LaTeX, maks 24 karakter; yang ditanyakan "x" atau "?".
- Bentuk "figure" (pilih satu; isi yang perlu saja; ukuran ditulis {"length":6,"label":"6 cm"};
  "length" selalu angka, hilangkan bila tidak diketahui):
  {"kind":"triangle","points":["A","B","C"],"sides":[{"length":6,"label":"6 cm"},{"length":8,"label":"8 cm"},{"label":"x"}],"rightAngleAt":"B"}
    (sides: AB,BC,CA; sisi miring di depan rightAngleAt; opsional "equalSides":[1,2], "angles" per titik: {"degrees":50,"label":"50°"} atau {}; degrees selalu diisi)
  {"kind":"quadrilateral","shape":"square|rectangle|parallelogram|rhombus|trapezoid|kite","points":["A","B","C","D"],"sides":[AB,BC,CD,DA],"height":ukuran,"diagonals":[AC,BD]} (trapezoid: AB sejajar CD; kite: AB=BC, CD=DA)
  {"kind":"circle","center":"O","radius":ukuran,"diameter":ukuran,"sector":{"degrees":90,"label":"90°"},"chord":{"degrees":80}}
  {"kind":"angle","vertex":"O","arms":["A","B","C"],"angles":[{"degrees":110,"label":"110°"},{"degrees":70,"label":"x°"}]}
  {"kind":"solid","shape":"cube|cuboid|prism|pyramid|cylinder|cone|sphere","side":ukuran,"length":ukuran,"width":ukuran,"height":ukuran,"radius":ukuran,"slant":ukuran} (prism: alas segitiga sama kaki, side=alas, height=tinggi alas, length=panjang prisma)
  {"kind":"coordinate","x":[-5,5],"y":[-5,5],"points":[{"x":2,"y":3,"label":"A"}],"segments":[{"from":{"x":0,"y":0},"to":{"x":3,"y":4}}],"functions":[{"type":"linear","m":2,"c":-1}],"shaded":[titik]}
    (kuadrat: {"type":"quadratic","a":1,"b":0,"c":-3})
  {"kind":"number_line","min":-5,"max":5,"step":1,"points":[{"value":2}],"intervals":[{"from":-1,"to":3,"fromOpen":true}]} (maks 12 langkah)
  {"kind":"table","headers":["Nilai","6","7"],"rows":[["Banyak siswa","4","9"]]}
  {"kind":"bar_chart","categories":["Senin","Selasa"],"series":[{"values":[12,18]}],"yLabel":"Buku"}
  {"kind":"line_chart","xs":["Jan","Feb"],"series":[{"name":"Toko A","values":[20,24]}]} (maks 2 garis)
  {"kind":"pie_chart","unit":"%","slices":[{"label":"Bus","value":40},{"label":"Sepeda","value":60}]}`;
