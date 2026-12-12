# Baustelle
Projekterfassung und Dokumentation 


# Architektur
+-----------------------------------------------------------------------+
|  BROWSER / PWA (Offline-First Single-File App)                        |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Benutzeroberflaeche         |<--->| Media & Input Engine        |  |
|  | (Formular, Historie, Admin) |     | (Zeitstempel, Signatur,     |  |
|  +-----------------------------+     |  Spracheingabe)             |  |
|                 ^                    +-----------------------------+  |
|                 |                                                     |
|                 v                                                     |
|  +-----------------------------+     +-----------------------------+  |
|  | IndexedDB                   |---->| Export Engines              |  |
|  | (LeistungsnachweisDB)       |     | - DIN-A4 Druck / PDF        |  |
|  +-----------------------------+     | - Word (.doc)               |  |
|                 ^                    | - Excel (.xlsx via ExcelJS) |  |
|                 |                    +-----------------------------+  |
+-----------------|-----------------------------------------------------+
                  | Bidirektionaler Sync (bei Online-Status)
                  v
+-----------------------------------------------------------------------+
|  GOOGLE FIREBASE BACKEND                                              |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Firebase Auth               |---->| Cloud Firestore             |  |
|  | (Anonymous Sign-In)         |     | (Real-Time Sync &           |  |
|  +-----------------------------+     |  Last-Write-Wins)           |  |
|                                      +-----------------------------+  |
+-----------------------------------------------------------------------+
