# Moj Trener – aplikacija za fitness trenere

Web aplikacija koja na jednom mjestu povezuje klijente, raspored, pakete treninga,
uplate i napredak. Zamjenjuje bilježnicu i Excel — sve je dostupno na klik.

## Koncept

Osnova je kartica klijenta iz koje trener vidi što je dogovoreno, što je odrađeno,
koliko treninga preostaje i kako klijent napreduje.

- **Danas** (naslovna stranica) — tjedni pregled termina i sekcija "Zahtijeva pažnju":
  termini koje treba označiti, klijenti kojima ističe paket i nepodmirene uplate.
- **Klijenti** — profil svakog klijenta: cilj treniranja (mršavljenje, masa, snaga,
  kondicija ili individualni cilj), početna/ciljana težina, i pet kartica:
  - **Profil** — sažetak trenutnog stanja (aktivni paket, preostalo, dug, sljedeći termin).
  - **Raspored** — tjedni termini koji se ponavljaju svaki tjedan.
  - **Treninzi** — evidencija odrađenih/otkazanih treninga; uz svaki odrađeni trening
    mogu se upisati izvedene vježbe (serije, ponavljanja, opterećenje, trajanje), a
    "Napredak po vježbi" prikazuje povijest konkretne vježbe kroz vrijeme.
  - **Paketi i uplate** — klijentu se otvara ciklus (npr. 8 ili 12 treninga) s cijenom;
    svaki ciklus prati vlastitu potrošnju treninga i uplate (dopušteno djelomično
    plaćanje). Otvaranjem novog ciklusa prethodni ostaje u povijesti.
  - **Mjere i fotografije** — mjere (težina, opsezi, % masti) s datumom, pri čemu
    novi unos ne briše stari nego nadopunjuje povijest; fotografije s mogućnošću
    odabira više datuma za usporedni prikaz jedne pored druge.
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
