# SQL-Vertrag des Portals

## Aktive Datenquelle

Für Inventar, Konfigurationsprüfungen und Supportstatus liest der Modus `SqlServer` in `SQLPortal` aus `[dbo].[v_SQLPortalDataOverview]`, `[dbo].[ComplianceRules]`, `[dbo].[ComplianceResults]`, `[dbo].[ComplianceCurrentValues]` und `[dbo].[SQLServerSupportLifecycle]`. Schreibrechte sind nicht erforderlich. Die feste Zuordnung befindet sich in `ZolPortalRepository`.

Für automatische Restoretests verwendet die Anwendung eine zweite Read-only-Verbindung zur Datenbank `RestoreTest` und liest `[dbo].[RestoreResults]`. Die Grundgesamtheit bleibt unabhängig vom gewählten Zeitraum immer das aktuelle Datenbankinventar aus `SQLPortal`. Für die Kennzahlen, den Zeitraumstatus und die Restorehäufigkeit kann zwischen 1, 2, 3 und 5 Jahren sowie der gesamten verfügbaren Historie gewählt werden. Eine Datenbank gilt nur dann als abgedeckt, wenn sowohl `RestoreResult` als auch `DbccResult` innerhalb des gewählten Zeitraums den Wert `Success` haben. Fehlgeschlagene, übersprungene und nicht getestete Datenbanken bleiben in der offenen Restmenge. Zusätzlich unterscheidet das Portal zwischen nie, einmal und mehrfach wiederhergestellt; Testläufe oberhalb des ersten Restores werden als Wiederholungsläufe ausgewiesen. Die Detailansicht lädt unabhängig vom Zeitraum die vollständige chronologische Testhistorie und kennzeichnet Einträge innerhalb beziehungsweise außerhalb der Auswahl. Ergebnisse ohne Testzeitpunkt bleiben sichtbar, werden aber keinem zeitlich begrenzten Zeitraum zugerechnet.

- Server: Gruppierung über `hardwareid`, ersatzweise `hostname` oder `sqlserverinstance`.
- Umgebung: Die Klassifizierung zwischen dem ersten und zweiten `#` in `description` wird auf `DEV`, `PROD` oder `CONS` normalisiert, beispielsweise `100088#DEV#Zollner SQL Cluster Node 2`.
- Serverdetails: Der Detailendpunkt gibt sämtliche Spalten der neuesten passenden Zeile aus `v_SQLPortalDataOverview` sowie Datenbanken und Compliance-Prüfungen zurück.
- Datenbankdetails: Der Detailendpunkt gibt sämtliche Spalten der neuesten passenden Zeile aus `v_SQLPortalDataOverview` und datenbankspezifische Compliance-Prüfungen zurück.
- Datenbanken: `sqldb_name`, `sqldb_size`, Recovery Model, User Access, Business Contact und Full-Backup-Pfad.
- Snapshot: Bei mehrfach vorhandenen Server-/Datenbankkombinationen wird der neueste nichtleere `scan_date` verwendet.
- Nullwerte: werden als unbekannt beziehungsweise `NULL` weitergegeben und nicht durch erfundene Messwerte ersetzt.
- Status: bleibt `Unbewertet`, weil die Tabelle keinen belastbaren Live- oder Health-Status enthält.
- Konfiguration: Der SOLL-Wert und die Beschreibung kommen vorrangig aus `ComplianceRules`; `ComplianceResults` liefert Server, Instanz, Scope, IST-/Configured-/Running-Werte und den Bewertungsstatus. `CollectedAt` bezeichnet die Erfassung des IST-Werts, `EvaluatedAt` die spätere Bewertung. Es werden sowohl konforme als auch abweichende Ergebnisse gespeichert.
- Analysen: `ComplianceCurrentValues` liefert den jeweils letzten `CpuCoreCount`. Mehrere SQL-Instanzen desselben Hosts werden für die Kernsumme nur einmal berücksichtigt; Developer und Express zählen nicht zum Lizenzbedarf.
- Konfigurations-Snapshot: Je Kombination aus Server, Instanz, Datenbank, Objekt und Check wird nur der neueste Datensatz nach `EvaluatedAt` angezeigt.
- Bewertung: `COMPLIANT` wird als `Konform`, `NON_COMPLIANT` als `Abweichung` und nicht auswertbare Zustände als `Nicht ermittelt` angezeigt.
- Supportstatus: `SQLServerSupportLifecycle` liefert Mainstream- und Extended-Supportende. Produktnamen werden auf die SQL-Server-Versionsfamilie normalisiert; nach Ende des Extended Supports wird eine Version als `Nicht unterstützt` markiert. Nicht zuordenbare Versionen bleiben sichtbar als `Unbekannt`.

Die Readiness-Prüfung prüft Verbindung, Existenz und Leseberechtigung für die Inventar-View, die vier Inventar- und Konfigurationstabellen sowie die Restoretest-Tabelle.

## Backups

Der Portal-Login benötigt zusätzlich `SELECT` auf `SQLPortal.dbo.BackupReport` und `SQLPortal.dbo.BackupRules`. Das Portal liest beide Tabellen über die vorhandene Portalverbindung. Es verändert keine Sicherungen oder Regeln.

- Die Übersicht kombiniert die jüngsten Inventareinträge je Instanz und Datenbank mit den gemeldeten Sicherungen. Auch Datenbanken ohne Sicherung und Sicherungen ohne Inventareintrag bleiben sichtbar. Die Serverzeile fasst alle Instanzen eines Hosts zusammen. Die Standardinstanz wird als Hostname geführt.
- Berücksichtigt werden LOG, DIFF und FULL einschließlich Copy-only. Bei wiederholten Erfassungen mit gleicher Instanz, Datenbank, Typ, Quelle, Quell-ID und Startzeit zählt nur die jüngste Meldung. Ohne Quelle oder Quell-ID zählt jede Zeile einzeln.
- `SUCCESS` zählt als erfolgreich, jeder andere befüllte Status als nicht erfolgreich. Unbekannte Status erscheinen nur in der Historie. Maßgeblich ist die Endzeit, ersatzweise die Startzeit. Der Zeitraum beschränkt nur die Zähler. Die API kennzeichnet UTC ausdrücklich, das Portal zeigt Start, Ende und Erfassung in `Europe/Berlin` an.
- Leere oder fehlende Auswahlfelder einer Regel gelten für alle Werte. Die Datenbank hat Vorrang vor der Instanz, dann folgen der Sicherungstyp und die Zahl der Einschränkungen auf Umgebung, Clustertyp und Edition. Bei gleicher Priorität gilt zuerst die Ausnahme, sonst die kürzere Frist. Umgebung und Clustertyp stammen aus der neuesten Instanzklassifikation in `ComplianceResults`, ersatzweise aus der Inventarbeschreibung. Die Edition stammt aus `sqlserverskuname`.
- `MaxAgeHours = NULL` nimmt den Typ von der Prüfung aus. Ohne passende Regel erfolgt keine Prüfung. Bei aktiver Regel zählt je Instanz, Datenbank und Typ eine Abweichung, wenn der letzte erfolgreiche Abschluss fehlt oder sein Alter in UTC die Frist überschreitet. Beispielhaft gilt für PROD eine FULL-Frist von 192 Stunden vor der allgemeinen Frist von 336 Stunden.

## SQL-Agent-Jobs

Der Tab „Jobs“ verwendet die vorhandene Verbindung zur Datenbank `SQLPortal`. Der Portal-Login benötigt `SELECT` auf `[dbo].[JobRunHistory]`, `[dbo].[JobMonitoringRules]` und `[dbo].[v_SQLPortalDataOverview]`.

- Die Jobübersicht verwendet den jüngsten passenden Inventarscan je Server. Umgebung und Servertyp stehen neben dem Servernamen und sind filterbar. Das Scandatum entspricht `scan_date` aus dem Inventar und ist unabhängig vom gewählten Zeitraum der Jobhistorie.

- Die Jobhistorie verwendet Gesamtergebnisse mit `StepName = '(Job outcome)'` und dem Abschlussstatus `Succeeded`, `Failed`, `Canceled` oder `Cancelled`. Zeitangaben entsprechen der gespeicherten SQL-Server-Ortszeit. Falls `StartDate` fehlt, verwendet das Portal `RunDate`.
- Die API wertet jede passende Regel je SQL-Instanz anhand der Datenbankzeit und der Regelspalte `MonitoringWindowHours` aus. `EXACT` und `MINIMUM` vergleichen die Laufanzahl mit `ExpectedRuns`. `NONE` deaktiviert diese Prüfung. Eine aktivierte Erfolgsprüfung schlägt bei mindestens einem Lauf mit dem Status `Failed` fehl. Abgebrochene Läufe zählen zur Laufanzahl.
- Die API erkennt fehlende Läufe auch dann, wenn der Job nur in älteren Einträgen der importierten Historie bekannt ist. Für Regeln mit konkreter Umgebung oder konkretem Servertyp nutzt sie die jüngste passende Instanzklassifizierung aus `[dbo].[ComplianceResults]`, sofern diese verfügbar ist. Regeln mit `ALL` für beide Felder gelten auch ohne Instanzklassifizierung.
- Der Zeitraum im Jobs-Tab steuert die Serverstatistik und die angezeigte Historie. Im Serverfenster erscheint pro SQL-Instanz und Job eine Zeile. Ein Klick öffnet die Läufe dieses Jobs im gewählten Zeitraum mit der jeweiligen Agent-Meldung. Regelabweichungen bleiben bei historisch bekannten Jobs auch ohne Lauf im gewählten Historienzeitraum sichtbar.
- Das Dashboard zeigt bis zu fünf der jüngsten fehlgeschlagenen oder abgebrochenen Läufe aus `JobRunHistory`. „Alle anzeigen“ öffnet den Jobs-Tab mit dem Serverfilter für nicht erfolgreiche Läufe in der Historie.

## Generischer View-Vertrag (derzeit nicht aktiv)

Der folgende Vertrag dokumentiert die frühere generische Repository-Variante und kann für spätere Datenquellen wiederverwendet werden. Die aktuell registrierte Implementierung verwendet diese Views nicht.

Das Portal behandelt alle Werte als zeitversetzte Snapshots. Es leitet aus alten oder fehlenden Datensätzen ausdrücklich keinen Online-/Offline-Status ab. `CollectedAtUtc` muss deshalb immer den tatsächlichen Erfassungszeitpunkt enthalten.

## `portal.vServerOverview`

| Spalte | SQL-Typ | Null | Bedeutung |
| --- | --- | --- | --- |
| `Id` | `int` | nein | stabile technische ID |
| `Name` | `nvarchar(128)` | nein | Anzeigename des Servers |
| `InstanceName` | `nvarchar(256)` | nein | vollständiger Instanzname |
| `Environment` | `nvarchar(50)` | nein | z. B. Produktion, Abnahme, Entwicklung |
| `Version` | `nvarchar(100)` | nein | SQL-Server-Version |
| `Edition` | `nvarchar(100)` | nein | Edition |
| `DatabaseCount` | `int` | nein | Anzahl Datenbanken |
| `MemoryGb` | `decimal(12,2)` | ja | installierter beziehungsweise verfügbarer RAM des Servers in GB |
| `CollectedAtUtc` | `datetimeoffset` | nein | Erfassungszeitpunkt in UTC |

## `portal.vConfigurationCheck`

Diese View bildet die fachliche Verbindung zwischen der SOLL-Tabelle und den je Server erfassten IST-Werten. Das Portal übernimmt den fertigen Status aus der View und verändert keine Daten.

| Spalte | SQL-Typ | Null | Bedeutung |
| --- | --- | --- | --- |
| `Id` | `int` | nein | stabile, eindeutige ID der Prüfung |
| `ServerId` | `int` | nein | Verweis auf die Server-ID |
| `ServerName` | `nvarchar(128)` | nein | Anzeigename des Servers |
| `Environment` | `nvarchar(50)` | nein | Umgebung |
| `Category` | `nvarchar(80)` | nein | z. B. Sicherheit, Parallelität oder TempDB |
| `ParameterName` | `nvarchar(256)` | nein | eindeutiger Name des Parameters |
| `ExpectedValue` | `nvarchar(256)` | nein | aufbereiteter SOLL-Wert |
| `ActualValue` | `nvarchar(256)` | ja | aufbereiteter IST-Wert |
| `Unit` | `nvarchar(30)` | ja | optionale Einheit, z. B. MB oder Dateien |
| `Status` | `nvarchar(30)` | nein | `Konform`, `Abweichung` oder `Nicht ermittelt` |
| `Deviation` | `nvarchar(500)` | ja | optionale Erläuterung der Abweichung |
| `CollectedAtUtc` | `datetimeoffset` | nein | Erfassungszeitpunkt des IST-Werts in UTC |

Ein mögliches Grundmuster für die Zuordnung ist:

```sql
CREATE OR ALTER VIEW portal.vConfigurationCheck
AS
SELECT
    Id              = CAST((server.ServerId * 100000) + target.ParameterId AS int),
    ServerId        = CAST(server.ServerId AS int),
    ServerName      = CAST(server.ServerName AS nvarchar(128)),
    Environment     = CAST(server.Environment AS nvarchar(50)),
    Category        = CAST(target.Category AS nvarchar(80)),
    ParameterName   = CAST(target.ParameterName AS nvarchar(256)),
    ExpectedValue   = CAST(target.ExpectedValue AS nvarchar(256)),
    ActualValue     = CAST(actual.ActualValue AS nvarchar(256)),
    Unit            = CAST(target.Unit AS nvarchar(30)),
    Status          = CAST(CASE
        WHEN actual.ActualValue IS NULL THEN N'Nicht ermittelt'
        WHEN LTRIM(RTRIM(actual.ActualValue)) = LTRIM(RTRIM(target.ExpectedValue)) THEN N'Konform'
        ELSE N'Abweichung'
    END AS nvarchar(30)),
    Deviation       = CAST(CASE
        WHEN actual.ActualValue IS NULL THEN N'Kein aktueller IST-Wert vorhanden'
        WHEN LTRIM(RTRIM(actual.ActualValue)) <> LTRIM(RTRIM(target.ExpectedValue))
            THEN CONCAT(N'IST ', actual.ActualValue, N', erwartet ', target.ExpectedValue)
        ELSE NULL
    END AS nvarchar(500)),
    CollectedAtUtc  = CAST(COALESCE(actual.CollectedAtUtc, server.CollectedAtUtc) AS datetimeoffset)
FROM dbo.YourConfigurationTarget AS target
CROSS JOIN dbo.YourManagedServer AS server
LEFT JOIN dbo.YourConfigurationActual AS actual
    ON actual.ServerId = server.ServerId
   AND actual.ParameterName = target.ParameterName;
GO
```

Tabellen- und Spaltennamen sowie die ID-Bildung sind anzupassen. Falls Parameter numerisch, boolesch oder mit Toleranz verglichen werden, sollte die Normalisierung und Bewertung ebenfalls in dieser View erfolgen.

## `portal.vDatabaseOverview`

| Spalte | SQL-Typ | Null | Bedeutung |
| --- | --- | --- | --- |
| `Id` | `int` | nein | stabile technische ID |
| `ServerId` | `int` | nein | Verweis auf die Server-ID |
| `ServerName` | `nvarchar(128)` | nein | redundanter Anzeigename für Listen |
| `Name` | `nvarchar(128)` | nein | Datenbankname |
| `Environment` | `nvarchar(50)` | nein | Umgebung |
| `Status` | `nvarchar(20)` | nein | `Gesund`, `Warnung` oder `Kritisch` |
| `State` | `nvarchar(60)` | nein | z. B. `ONLINE` oder `RECOVERY_PENDING` |
| `RecoveryModel` | `nvarchar(20)` | nein | `FULL`, `SIMPLE` oder `BULK_LOGGED` |
| `CompatibilityLevel` | `int` | nein | Compatibility Level |
| `SizeGb` | `decimal(18,2)` | nein | Gesamtgröße |
| `DataUsedPercent` | `decimal(5,2)` | ja | belegter Datenbereich |
| `LogUsedPercent` | `decimal(5,2)` | ja | belegtes Transaktionslog |
| `LastFullBackupAtUtc` | `datetimeoffset` | ja | letztes Full Backup |
| `LastLogBackupAtUtc` | `datetimeoffset` | ja | letztes Log Backup |
| `Owner` | `nvarchar(128)` | nein | Datenbank-Owner |
| `CollectedAtUtc` | `datetimeoffset` | nein | Erfassungszeitpunkt in UTC |

## Grundgerüst

```sql
IF SCHEMA_ID(N'portal') IS NULL
    EXEC(N'CREATE SCHEMA portal AUTHORIZATION dbo;');
GO

-- Beispiel: Inventarspalten auf die vorhandene Tabelle abbilden.
CREATE OR ALTER VIEW portal.vServerOverview
AS
SELECT
    Id              = CAST(source.ServerId AS int),
    Name            = CAST(source.ServerName AS nvarchar(128)),
    InstanceName    = CAST(source.InstanceName AS nvarchar(256)),
    Environment     = CAST(source.Environment AS nvarchar(50)),
    Version         = CAST(source.ProductVersion AS nvarchar(100)),
    Edition         = CAST(source.Edition AS nvarchar(100)),
    DatabaseCount   = CAST(source.DatabaseCount AS int),
    MemoryGb        = CAST(source.MemoryGb AS decimal(12,2)),
    CollectedAtUtc  = CAST(source.CollectedAtUtc AS datetimeoffset)
FROM dbo.YourServerSource AS source;
GO
```

Das Beispiel ist vor der Ausführung an die echten Tabellen- und Spaltennamen anzupassen. Für die Datenbank-View gilt dasselbe Prinzip.

## Lokaler Read-only-SQL-Login

```sql
USE [master];
GO

IF SUSER_ID(N'SqlPortal') IS NULL
    CREATE LOGIN [SqlPortal]
        WITH PASSWORD = N'CHANGE_ME',
             CHECK_POLICY = ON,
             CHECK_EXPIRATION = ON;
GO

USE [SQLPortal];
GO

IF USER_ID(N'SqlPortal') IS NULL
    CREATE USER [SqlPortal] FOR LOGIN [SqlPortal];
GO

GRANT SELECT ON OBJECT::[dbo].[v_SQLPortalDataOverview] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[ComplianceRules] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[ComplianceResults] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[ComplianceCurrentValues] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[SQLServerSupportLifecycle] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[JobRunHistory] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[JobMonitoringRules] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[BackupReport] TO [SqlPortal];
GRANT SELECT ON OBJECT::[dbo].[BackupRules] TO [SqlPortal];

DENY INSERT, UPDATE, DELETE ON OBJECT::[dbo].[ComplianceRules] TO [SqlPortal];
DENY INSERT, UPDATE, DELETE ON OBJECT::[dbo].[ComplianceResults] TO [SqlPortal];
DENY INSERT, UPDATE, DELETE ON OBJECT::[dbo].[ComplianceCurrentValues] TO [SqlPortal];
DENY INSERT, UPDATE, DELETE ON OBJECT::[dbo].[SQLServerSupportLifecycle] TO [SqlPortal];
GO

USE [RestoreTest];
GO

IF USER_ID(N'SqlPortal') IS NULL
    CREATE USER [SqlPortal] FOR LOGIN [SqlPortal];
GO

GRANT SELECT ON OBJECT::[dbo].[RestoreResults] TO [SqlPortal];
DENY INSERT, UPDATE, DELETE ON OBJECT::[dbo].[RestoreResults] TO [SqlPortal];
GO
```

`CHANGE_ME` muss durch ein starkes, ausschließlich außerhalb des Repositories gespeichertes Kennwort ersetzt werden. Der Login darf keiner Server- oder Datenbankrolle mit Schreibrechten angehören. Die Anwendung benötigt keine weiteren SQL-Berechtigungen.

