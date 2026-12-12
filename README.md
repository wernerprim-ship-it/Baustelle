# Baustelle
Projekterfassung und Dokumentation 


# Architektur

flowchart TD
    subgraph Client [Browser / PWA - Offline-First]
        UI[Benutzeroberflaeche: Formular, Historie, Admin]
        Media[Media & Input: Foto-Zeitstempel, Touch-Signatur, Spracheingabe]
        IDB[(IndexedDB: LeistungsnachweisDB)]
        Print[DIN-A4 Druck / PDF]
        Word[Word Export .doc]
        Excel[Excel Export .xlsx mit ExcelJS]
    end

    subgraph Cloud [Google Firebase Backend]
        Auth[Firebase Auth: Anonymous Sign-In]
        Firestore[(Cloud Firestore: Real-Time Sync)]
    end

    UI <--> Media
    UI <--> IDB
    IDB --> Print
    IDB --> Word
    IDB --> Excel
    IDB <-->|Bidirektionaler Sync| Firestore
    Auth -.->|Authentifiziert| Firestore
