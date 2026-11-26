# Moj Trener – aplikacija za fitness trenere

Web aplikacija koja na jednom mjestu povezuje klijente, raspored, pakete treninga,
uplate i napredak. Zamjenjuje bilježnicu i Excel — sve je dostupno na klik.

## Koncept

Osnova je kartica klijenta iz koje trener vidi što je dogovoreno, što je odrađeno,
koliko treninga preostaje i kako klijent napreduje.

- **Danas** (naslovna stranica) — red KPI kartica (aktivni klijenti, treninzi danas,
  prihod ovaj mjesec, ukupni dug), tjedni pregled termina i sekcija "Zahtijeva pažnju":
  termini koje treba označiti, klijenti kojima ističe paket i nepodmirene uplate.
- **Klijenti** — profil svakog klijenta: cilj treniranja (vrsta, opis, ciljani datum i
  ciljane mjere po svakom parametru), i pet kartica:
  - **Profil** — sve relevantne mjere (težina, struk, grudi, bokovi, nadlaktica, bedro,
    % masti) s usporedbom početno/trenutno/cilj i oznakom napreduje li klijent prema
    cilju; stanje aktivnog paketa; pregled dolazaka (omjer odrađeno/otkazano/izostanaka).
  - **Raspored** — tjedni termini koji se ponavljaju svaki tjedan.
  - **Treninzi** — evidencija odrađenih/otkazanih treninga; uz svaki odrađeni trening
    mogu se upisati i urediti izvedene vježbe (serije, ponavljanja, opterećenje,
    trajanje), a "Napredak po vježbi" prikazuje i omogućuje uređivanje povijesti
    konkretne vježbe kroz vrijeme.
  - **Paketi i uplate** — graf "Financije kroz vrijeme" (kumulativno naplaćeno naspram
    uplaćenog, od prvog ciklusa do danas) te sami ciklusi: klijentu se otvara ciklus
    (npr. 8 ili 12 treninga) s cijenom; svaki ciklus prati vlastitu potrošnju treninga
    i uplate (dopušteno djelomično plaćanje). Otvaranjem novog ciklusa prethodni ostaje
    u povijesti.
  - **Mjere i fotografije** — graf "Analiza napretka" (odabir mjere, isprekidana linija
    cilja, hover s točnom vrijednošću) iznad tablice mjera; nova mjerenja ne brišu
    stara nego nadopunjuju povijest; fotografije s mogućnošću odabira više datuma za
    usporedni prikaz jedne pored druge.
- **Financije** — pregled uplata i dugovanja svih klijenata, filtriranje po razdoblju.
- **Postavke** — pravilo otkazivanja (troši li kasno otkazivanje/nedolazak trening iz
  paketa) i prag za podsjetnik o isteku paketa.

### Kako se trening knjiži na paket

Odrađen trening uvijek troši trening iz klijentovog aktivnog (najnovijeg) ciklusa.
Otkazivanje na vrijeme i otkazivanje od strane trenera nikad ne troše trening.
Kasno otkazivanje i nedolazak troše trening prema pravilu iz Postavki (uključeno
po zadanom). Plaćanje i potrošnja paketa vode se odvojeno: klijent može imati
preostale treninge, a istovremeno dugovati dio iznosa.

## Podaci

Svi podaci (uključujući fotografije) spremaju se lokalno u pregledniku (IndexedDB) —
nema potrebe za serverom ili internetskom vezom nakon prvog učitavanja.

## Pokretanje

```bash
npm install
npm run dev      # razvojni server
npm run build    # produkcijska verzija (dist/), spremna za hosting na bilo kojem statičkom hostingu
```

## Tehnologije

React + TypeScript + Vite, Dexie.js (IndexedDB), react-router-dom, date-fns.
