// What a generation prompt says about figures (D-052, D-053). The model sends data; code draws it.
export const FIGURE_RULES_VERSION = "figure-rules.id@1";

export const FIGURE_RULES = `- Gambar: bila soal lebih jelas dengan gambar (bangun datar, lingkaran, sudut, bangun ruang,
  bidang koordinat, garis bilangan, tabel, atau diagram), tambahkan field "figure" pada soal itu
  dan sebut gambarnya di stem_md ("Perhatikan gambar berikut."). Soal yang tidak memerlukan gambar
  TIDAK memakai field "figure". Jangan menulis SVG, HTML, atau kode gambar apa pun.
- Setiap angka pada label gambar HARUS juga tertulis di stem_md, jawaban, atau verification_claims.
  Label berupa teks biasa tanpa LaTeX, paling banyak 24 karakter. Gambar tidak boleh
  membocorkan jawaban: bagian yang ditanyakan diberi label "x" atau "?".
- Bentuk "figure" (pilih SATU, isi hanya yang perlu):
  {"kind":"triangle","points":["A","B","C"],"sides":[{"length":6,"label":"6 cm"},{"length":8,"label":"8 cm"},{"label":"x"}],"rightAngleAt":"B"}
    (sides: AB, BC, CA; "angles":[{"degrees":50,"label":"50°"}] untuk sudut di A, B, C;
    "equalSides":[1,2] untuk sisi sama panjang)
  {"kind":"quadrilateral","shape":"rectangle","points":["A","B","C","D"],"sides":[{"length":12,"label":"12 cm"},{"length":5,"label":"5 cm"}]}
    (shape: square, rectangle, parallelogram, rhombus, trapezoid, kite; boleh "height" dan
    "diagonals" berisi {"length","label"}; sisi trapesium sejajar: AB dan CD)
  {"kind":"circle","center":"O","radius":{"label":"14 cm"}}  (boleh "diameter", "sector":{"degrees":90,"label":"90°"}, "chord":{"degrees":80})
  {"kind":"angle","vertex":"O","arms":["A","B","C"],"angles":[{"degrees":110,"label":"110°"},{"degrees":70,"label":"x°"}]}
  {"kind":"solid","shape":"cuboid","length":{"length":10,"label":"10 cm"},"width":{"length":4,"label":"4 cm"},"height":{"length":6,"label":"6 cm"}}
    (shape: cube ("side"), cuboid, prism ("side", "height", "length"), pyramid ("side", "height",
    "slant"), cylinder dan cone ("radius", "height", "slant"), sphere ("radius"))
  {"kind":"coordinate","x":[-5,5],"y":[-5,5],"points":[{"x":2,"y":3,"label":"A"}],"functions":[{"type":"linear","m":2,"c":-1}]}
    (juga "segments":[{"from":{"x":0,"y":0},"to":{"x":3,"y":4}}], "shaded" berisi titik sudut,
    fungsi "quadratic" dengan "a","b","c")
  {"kind":"number_line","min":-5,"max":5,"step":1,"points":[{"value":2,"label":"p"}],"intervals":[{"from":-1,"to":3,"fromOpen":true}]}
    (paling banyak 12 langkah dari min ke max)
  {"kind":"table","headers":["Nilai","6","7"],"rows":[["Banyak siswa","4","9"]]}
  {"kind":"bar_chart","categories":["Senin","Selasa"],"series":[{"values":[12,18]}],"yLabel":"Buku"}
  {"kind":"line_chart","xs":["Jan","Feb"],"series":[{"name":"Toko A","values":[20,24]}]}
  {"kind":"pie_chart","unit":"%","slices":[{"label":"Bus","value":40},{"label":"Sepeda","value":60}]}`;
