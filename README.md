# SQL Operations Portal

Read-only-Webportal für den zentralen Überblick über zeitversetzt erfasste Microsoft-SQL-Server- und Datenbankdaten. Das Portal ist bewusst als Snapshot-Inventar aufgebaut und behauptet weder Live-Verfügbarkeit noch aktuelle CPU-Auslastung. Im SQL-Modus liest es Inventar-, Konfigurations-, Analyse- und Supportdaten aus `SQLPortal`. Ergebnisse der automatischen Backup-Validierung kommen zusätzlich aus `[RestoreTest].[dbo].[RestoreResults]`. Im Demo-Modus bleibt die Oberfläche ohne Datenbank erreichbar.

## Enthalten

- Dashboard mit Bestands-, RAM- und Datenalter-Kennzahlen
- sofort sichtbarer Microsoft-Supportstatus je eingesetzter SQL-Server-Version
- Backups mit Serverstatistik, Regelabweichungen je Datenbank und vollständiger LOG-, DIFF- und FULL-Historie in Berliner Zeit
- wählbare Zeitraumquote automatischer Restore- und DBCC-Tests mit Restorehäufigkeit, Wiederholungsläufen, vollständiger Testhistorie, Fehlerkategorien und Detailansicht
- SQL-Agent-Jobs mit filterbarer Serverliste, Erfolgsquoten, Historie mit Meldungen je Job und nicht erfolgreichen Läufen im Dashboard
- filter- und sortierbare Serverübersicht mit installierter RAM-Kapazität
- filter- und sortierbare Datenbankübersicht
- Konfigurationsprüfung mit SOLL-/IST-Vergleich, Compliance-Kennzahlen und Serverbewertung
- serverseitiges Paging und ausschließlich parametrisierte Filter
- Demo- und SQL-Server-Datenquelle
- Liveness- und Readiness-Endpunkte
- responsives React-/TypeScript-Frontend
- ASP.NET-Core-10-API
- Multi-Stage-Docker-Build
- Kubernetes-Basismanifeste mit restriktivem Security Context

## Schnellstart mit Docker

```powershell
docker compose up --build
```

Danach ist das Portal unter `http://localhost:8080` erreichbar. Standardmäßig werden Demo-Daten angezeigt.

## Lokale Entwicklung

Voraussetzungen: .NET 10 SDK und Node.js 24 oder neuer.

Terminal 1:

```powershell
dotnet run --project src/SqlPortal.Api
```

Terminal 2:

```powershell
Set-Location src/SqlPortal.Web
npm.cmd install
npm.cmd run dev
```

Das Frontend läuft dann auf `http://localhost:5173` und leitet API-Aufrufe an `http://localhost:5080` weiter.

## SQL Server anschließen

1. Den lokalen SQL-Login `SqlPortal` mit ausschließlich `SELECT` auf den dokumentierten Objekten in `SQLPortal` sowie `[RestoreTest].[dbo].[RestoreResults]` verwenden.
2. `.env.example` als `.env` kopieren und `SQLPORTAL_PASSWORD` durch das echte Kennwort ersetzen.
3. Die Konfiguration verwendet SQL-Authentifizierung und `ApplicationIntent=ReadOnly`:

```powershell
$env:DataSource__Mode = "SqlServer"
$env:ConnectionStrings__PortalDatabase = "Server=tcp:DEZANT101V,1433;Database=SQLPortal;User ID=SqlPortal;Password=CHANGE_ME;Encrypt=True;TrustServerCertificate=True;ApplicationIntent=ReadOnly;Application Name=SQL Operations Portal"
$env:ConnectionStrings__RestoreTestDatabase = "Server=tcp:DEZANT101V,1433;Database=RestoreTest;User ID=SqlPortal;Password=CHANGE_ME;Encrypt=True;TrustServerCertificate=True;ApplicationIntent=ReadOnly;Application Name=SQL Operations Portal"
```

Für Docker wird die lokale, von Git ignorierte `.env` verwendet:

```powershell
Copy-Item .env.example .env
docker compose up --detach --build
```

`.env` wird von Git ignoriert. Das Kennwort gehört weder in das Image noch in Git. Für den ersten internen Verbindungstest ist in `.env.example` `TrustServerCertificate=True` gesetzt; nach Bereitstellung der Unternehmens-CA sollte dies auf `False` geändert werden.

`ApplicationIntent=ReadOnly` ersetzt keine Datenbankberechtigungen. Der Login muss auf SQL-Server-Seite auf `SELECT` für die dokumentierten Tabellen und Views begrenzt bleiben. Die Anwendung enthält im aktiven Repository ausschließlich feste, parametrisierte `SELECT`-Abfragen.

## API

| Endpunkt | Zweck |
| --- | --- |
| `GET /api/v1/overview` | aggregierte Dashboard-Daten |
| `GET /api/v1/servers` | Server mit Suche, Filtern, Sortierung und Paging |
| `GET /api/v1/servers/filters` | verfügbare SQL-Versionen und Editionen |
| `GET /api/v1/servers/{serverId}` | Serverparameter, Datenbanken und Konfigurationsprüfungen |
| `GET /api/v1/databases` | Datenbanken mit Suche, Filtern, Sortierung und Paging |
| `GET /api/v1/databases/{databaseId}` | sämtliche erfassten Parameter und Compliance-Daten einer Datenbank |
| `GET /api/v1/configuration/overview` | Compliance-Kennzahlen und Bewertung je Server |
| `GET /api/v1/configuration/checks` | SOLL-/IST-Prüfungen mit Suche, Filtern, Sortierung und Paging |
| `GET /api/v1/restore-tests/overview` | Abdeckung und Fehlerkategorien der Restoretests im gewählten Zeitraum |
| `GET /api/v1/restore-tests/databases` | Zeitraumstatus und letzte Restore-/DBCC-Ergebnisse aller Inventardatenbanken |
| `GET /api/v1/restore-tests/databases/{databaseId}/history` | vollständiger chronologischer Verlauf aller Restore-/DBCC-Tests einer Datenbank |
| `GET /api/v1/jobs/servers` | Anzahl und Erfolgsquote der Jobs je Server |
| `GET /api/v1/jobs/runs` | letzte Jobläufe oder vollständige Historie mit Suche, Ergebnis- und Serverfilter |
| `GET /api/v1/jobs/violations` | verletzte Jobregeln je SQL-Instanz im rollierenden 24-Stunden-Fenster, optional für einen `server` |
| `GET /api/v1/backups/servers` | Anzahl der Backups pro Server mit Datenbanken, Sicherungstypen und Regelbewertung |
| `GET /api/v1/backups/history` | Chronologische Backuphistorie einer Datenbank, neueste Sicherung zuerst |
| `GET /health/live` | Prozess-Liveness |
| `GET /health/ready` | Readiness inklusive SQL-Verbindung im SQL-Modus |
| `GET /openapi/v1.json` | OpenAPI-Beschreibung in der Development-Umgebung |

Listenendpunkte akzeptieren `search`, `environment`, `page`, `pageSize`, `sortBy` und `sortDirection`. Der Serverendpunkt unterstützt zusätzlich `version` und `edition`. Datenbank- und Konfigurationsendpunkt unterstützen außerdem `status`; beim Konfigurationsendpunkt filtert `category` den Servertyp.

Die Restoretest-Endpunkte akzeptieren `period` mit `365`, `730`, `1095`, `1825` oder `all`. Der Zeitraum ändert Kennzahlen, Zeitraumstatus und Restorehäufigkeit, nicht jedoch die Grundgesamtheit der Inventardatenbanken oder die vollständige Historie.

Die Jobliste akzeptiert `search`, `server`, `sqlInstance` und `jobName`, `status` (`successful`, `not-successful`), `history` (`true` für alle Läufe), `page` und `pageSize`. Mit `includeMessage=false` werden die Agent-Meldungen weggelassen. Der Klick auf einen Job lädt die Historie über den exakten Server-, Instanz- und Jobfilter. Die SQL-Quellen und die benötigten Leseberechtigungen stehen im [SQL-Vertrag](database/README.md#sql-agent-jobs).

Die Backupübersicht akzeptiert `historyDays` von 1 bis 90. Ohne Parameter zählt die API alle verfügbaren Sicherungen. Im Portal sind sieben Tage voreingestellt. Für die Historie sind `sqlInstance` und `databaseName` erforderlich. Optional sind `backupType` (`LOG`, `DIFF`, `FULL`) und `page` (ab 1, je 20 Einträge). Der [SQL-Vertrag](database/README.md#backups) beschreibt die Regelauswahl und Leserechte.

## Kubernetes

Die Basis liegt unter `deploy/kubernetes/base`. Vor dem Deployment müssen mindestens Image-Name, Ingress-Host, Datenquellenmodus und Secret-Verwaltung an den Zielcluster angepasst werden. Der Connection String mit dem SQL-Kennwort muss aus einem Kubernetes Secret beziehungsweise einem zentralen Secret Store kommen.

```powershell
kubectl apply -k deploy/kubernetes/base
```

`secret.example.yaml` ist nur eine Vorlage und wird nicht durch die Kustomization installiert. Für Produktion sollte ein vorhandener Secret Store beziehungsweise eine verschlüsselte Secret-Verwaltung verwendet werden.

## Noch bewusst offen

- Unternehmens-Login über OIDC/Entra ID; dafür werden Tenant, Client-ID und DBA-Gruppe benötigt.
- fachliche Ausgestaltung der einzelnen Tabs über die heute verfügbare Inventartabelle hinaus.
- Hochverfügbarkeit als nächste fachliche Ausbaustufe.

Vor einem zentralen Rollout muss die Authentifizierung aktiviert werden. Die jetzige Version ist für lokale Entwicklung beziehungsweise ein bereits vollständig abgeschottetes Testnetz gedacht.

