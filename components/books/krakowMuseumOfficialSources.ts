// Rechecked venue or exact branch websites, 2026-12-18.
// Input: included entries in data/travelBooks/museumPassports/krakow.json,
// matched exactly to the published edition by title; see the number beside each entry.
// Omit generic parent portals, event pages, dated bookings, PDF rules and unverified redirects.
export const officialMuseumUrls=new Map<string,string>([
  ["Zamek Królewski na Wawelu","https://wawel.krakow.pl/co-zwiedzac"], // #1
  ["Muzeum Książąt Czartoryskich","https://mnk.pl/oddzialy/czartoryscy/"], // #2
  ["Podziemia Rynku","https://muzeumkrakowa.pl/oddzialy/rynek-podziemny"], // #3
  ["Muzeum Lotnictwa Polskiego","https://muzeumlotnictwa.pl/kontakt/"], // #4
  ["Muzeum Witrażu","https://muzeumwitrazu.pl/kontakt/"], // #6
  ["Muzeum Inżynierii i Techniki","https://www.mit.krakow.pl/godziny-otwarcia-ceny-biletow-i-znizki/"], // #7
  ["WOMAI – Centrum Nauki i Zmysłów","https://womai.pl/faq/"], // #10
  ["Muzeum UJ Collegium Maius","https://maius.uj.edu.pl/pl-PL/zwiedzanie"], // #11
  ["MOCAK","https://mocak.pl/kontakt"], // #12
  ["Muzeum Farmacji UJ","https://muzeumfarmacji.uj.edu.pl/pl/zasady-zwiedzania/"], // #13
  ["Kraków Arcade Museum","https://www.krakowarcademuseum.com/"], // #14
  ["Kraków Pinball Museum","https://krakpin.com/godziny.html"], // #16
  ["Manggha","https://manggha.pl/zaplanuj-wizyte"], // #17
  ["Cricoteka","https://cricoteka.pl/pl/informacje-praktyczne/"], // #19
  ["Muzeum Armii Krajowej","https://muzeum-ak.pl/faq/"], // #20
  ["Muzeum Archeologiczne","https://ma.krakow.pl/odwiedz-muzeum/godziny-otwarcia/"], // #21
  ["Muzeum Elektroniki","https://krakow.muzeumelektroniki.pl/wystawa-komputerow/"], // #24
  ["Cogiteon","https://cogiteon.pl/wizyta/godziny"], // #25
  ["Żywe Muzeum Obwarzanka","https://www.muzeumobwarzanka.com/goscie-indywidualni/"], // #26
  ["Muzeum Geologiczne ING PAN","https://geomuzeumkrakow.pl/"], // #27
  ["Krakil – Muzeum Iluzji","https://krakil.pl/produkt/bilet/"], // #28
  ["Van Gogh & Vincent","https://vangoghandvincent.pl/pl/wizyta"], // #29
  ["Muzeum Etnograficzne","https://etnomuzeum.eu/godziny-otwarcia"], // #31
  ["Żydowskie Muzeum Galicja","https://galiciajewishmuseum.org/"], // #35
  ["Muzeum Spraw Wojskowych","https://mswojsk.com/"], // #37
  ["Barbakan","https://muzeumkrakowa.pl/oddzialy/barbakan"], // #43
  ["KL Płaszów","https://plaszow.org/en/education/individual-visitors"], // #46
  ["MNK Wyspiański","https://mnk.pl/oddzialy/wyspianski/"], // #48
  ["Pawilon Józefa Czapskiego","https://mnk.pl/oddzialy/czapscy/"], // #51
  ["Dworek Jana Matejki w Krzesławicach","https://www.palac-sztuki.krakow.pl/muzea/dworek-jana-matejki/"], // #57
  ["Muzeum Mariana Koniecznego – Ogród Rzeźb","https://www.mariankonieczny.pl/"], // #59
  ["Muzeum Przyrodnicze ISEZ PAN","https://www.isez.pan.krakow.pl/pl/muzeum"], // #60
  ["Centrum Edukacji Przyrodniczej UJ","https://cep.uj.edu.pl/pl-PL/wystawy/zwiedzanie"], // #61
  ["Muzeum Bursztynu","https://ambermuseum.eu/"], // #62
  ["Muzeum Ogrodu Botanicznego UJ","https://ogrod.uj.edu.pl/pl/zwiedzanie/podstawowe-info"], // #64
  ["Wheels & Heels","https://wheelsandheels.pl/pl"], // #69
  ["Świat Małych Techników","https://smt.edu.pl/kontakt/"], // #70
  ["Świat w Budowie","https://www.swiatwbudowie.pl/pl"], // #71
  ["House of Illusions","https://houseofillusions.pl/kup-bilety-new/"], // #72
  ["Muzeum Żywych Motyli","https://muzeum-motyli.pl/"], // #73
  ["Polonia Wax Museum","https://www.poloniawaxmuseum.com/kontakt/"], // #74
  ["Muzeum Tortur","https://muzeumtortur.pl/"], // #75
  ["Muzeum Dominikanów","https://muzeumdominikanow.pl/zaplanuj/"], // #77
  ["Muzeum Archidiecezjalne","https://archimuzeum.pl/bilety"], // #79
  ["Muzeum Jana Pawła II Wielkiego","https://mjanpawel2.pl/informacje-praktyczne/"], // #80
  ["Muzeum Marii Angeli Truszkowskiej","https://www.muzeum-mat.cssf.opoka.org.pl/?page_id=276"], // #83
  ["Muzeum Uniwersytetu Ekonomicznego","https://uek.krakow.pl/uniwersytet/struktura/muzeum-uek"], // #84
  ["Muzeum Rodu Książąt Lubomirskich","https://fundacjaksiazatlubomirskich.pl/"], // #87
  ["Muzeum Zabawek","https://muzeumzabawekrakow.pl/kontakt/"], // #89
  ["Muzeum Politechniki Krakowskiej","https://muzeum.pk.edu.pl/kontakt/"], // #90
  ["Muzeum Cystersów w Mogile","https://muzeumcystersow.pl/zwiedzanie/"], // #91
  ["Salonik Historii Pielęgniarstwa CM UJ","https://ipip.wnz.cm.uj.edu.pl/o-instytucie/salonik-historyczny/"], // #92
  ["Willa Decjusza","https://bilety.willadecjusza.pl/"], // #94
  ["Zespół klasztorny Paulinów Na Skałce","https://skalka.paulini.pl/"], // #95
  ["Wesoła Immersive","https://wesola.im/faq"], // #97
]);
