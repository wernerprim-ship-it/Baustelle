# Baustelle
Projekterfassung und Dokumentation 

flowchart TD
    subgraph Client ["📱 Browser / PWA (Offline-First Single-File App)"]
        UI["🖥️ Benutzeroberfläche<br/>(Formular, Historie, Admin)"]
        Media["📷 Media & Input Engine<br/>(Canvas-Komprimierung, Zeitstempel,<br/>Touch-Signatur, Web Speech API)"]
        IDB[("🗄️ IndexedDB<br/>(LeistungsnachweisDB)<br/>Berichte, Fotos, Mitarbeiter")]
        
        subgraph Exports ["📄 Client-Side Export Engines"]
            Print["🖨️ DIN-A4 Print / PDF<br/>(@media print)"]
            Word["📝 Word Export (.doc)<br/>(HTML-Blob)"]
            Excel["📊 Excel Export (.xlsx)<br/>(ExcelJS + Formeln + Bilder)"]
        end
    end

    subgraph Cloud ["☁️ Google Firebase Backend"]
        Auth["🔐 Firebase Auth<br/>(Anonymous Sign-In)"]
        Firestore[("🔥 Cloud Firestore<br/>(Real-Time Sync &<br/>Last-Write-Wins via updatedAt)")]
    end

    UI <--> Media
    UI <--> IDB
    IDB --> Exports
    IDB <-->|"Bidirektionaler Sync<br/>(bei Online-Status)"| Firestore
    Auth -.->|"Authentifiziert"| Firestore
