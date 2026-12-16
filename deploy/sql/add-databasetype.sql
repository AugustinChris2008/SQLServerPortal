-- Ergänzt dbo.BackupRules um DatabaseType ('System' | 'User').
-- Hinterlegt in deploy/sql, auszuführen von einem Login mit ALTER-Rechten auf [SQLPortal].

USE [SQLPortal];
GO

-- 1) Neue Spalte (idempotent, kupplungssicher)
IF COL_LENGTH('dbo.BackupRules', 'DatabaseType') IS NULL
    ALTER TABLE dbo.BackupRules ADD DatabaseType NVARCHAR(20) NULL;
GO

-- 2) Nur 'System' oder 'User' erlaubt (NULL = gilt für beide)
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_BackupRules_DatabaseType')
    ALTER TABLE dbo.BackupRules
    ADD CONSTRAINT CK_BackupRules_DatabaseType
    CHECK (DatabaseType IS NULL OR DatabaseType IN (N'System', N'User'));
GO

-- 3) Empfehlung: bestehende LOG-Regeln gelten nur für User-Datenbanken
--    (master/model/msdb/tempdb nehmen prinzipbedingt keine LOG-Backups)
UPDATE dbo.BackupRules
SET DatabaseType = N'User'
WHERE DatabaseType IS NULL AND BackupType = N'LOG';
GO

-- 4) Kontrolle
SELECT Environment, ClusterType, Edition, SqlInstance, DatabaseName, DatabaseType,
       BackupType, MaxAgeHours, Description
FROM dbo.BackupRules
ORDER BY BackupType, DatabaseName, Description;
