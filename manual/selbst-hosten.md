# Selbst hosten

Dieses Kapitel ist für die Person, die J;DE für die Schule betreibt. Es gibt nur einen Überblick. Die Einzelheiten stehen im Projekt auf GitHub und werden hier nicht wiederholt.

## Was Sie brauchen

| Teil | Technik | Hinweis |
|---|---|---|
| Server (`backend/`) | Node.js 22 mit Hono | Bietet die Schnittstelle unter `/api` |
| Datenbank | MariaDB | Speichert Kurse, Aufgaben und Abgaben |
| Lehrer-Web (`teacher/`) | statische Webseite | Wird auf derselben Domain wie der Server bereitgestellt |
| E-Mail (SMTP) | beliebiger Mailserver | Verschickt die Anmelde-Links an Lehrkräfte |
| App (`app/`) | Electron | Wird mit der Adresse Ihres Servers gebaut |

Das Projekt ist für einen Uberspace-Account beschrieben. Domain, Absenderadresse und Server sind Einstellungen und nirgends fest eingetragen.

## Schritte im Überblick

1. **Server und Lehrer-Web einrichten.** Datenbank anlegen, Server und Lehrer-Web auf den Server bringen und die E-Mail-Einstellungen eintragen. Ohne SMTP-Einstellungen schreibt der Server die Anmelde-Links nur in sein Protokoll. Das ist nur zum Entwickeln gedacht. Die Schritte stehen in [docs/deployment.md](https://github.com/mfreimueller/jide/blob/main/docs/deployment.md).
2. **Lehrkräfte-Konto anlegen.** Ein Konto legen Sie auf dem Server mit einem Befehl an (`npm run teacher:add`, siehe unten „Lehrkräfte hinzufügen“).
3. **App für Ihren Server bauen.** Die Adresse des Servers wird beim Bauen fest in die App eingebaut. Sie setzen dazu die Repository-Variable `JIDE_API_URL`. Die Schritte zum Bauen und Veröffentlichen der Windows- und Linux-App stehen in [docs/release.md](https://github.com/mfreimueller/jide/blob/main/docs/release.md).
4. **Prüfungsordner bereitstellen.** Der Prüfungsordner entsteht in einem eigenen Arbeitsablauf. Siehe [docs/exam-mode.md](https://github.com/mfreimueller/jide/blob/main/docs/exam-mode.md).

## Einstellungen des Servers

Der Server liest seine Einstellungen aus der Datei `.env`. Die wichtigsten:

| Einstellung | Bedeutung |
|---|---|
| `NODE_ENV=production` | Der Server startet nur, wenn `DATABASE_URL`, `ALLOWED_ORIGINS`, `PUBLIC_TEACHER_URL` und `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` gesetzt sind. Fehlt etwas, nennt die Fehlermeldung beim Start die Einstellung. Ohne `NODE_ENV=production` gelten Entwicklungs-Vorgaben. |
| `TRUSTED_PROXY_HOPS` | Anzahl der Reverse-Proxys zwischen Internet und Server (Vorgabe `1`). Daraus liest der Server die Adresse der Anfrage. Sie wird für die Begrenzung von Anmeldeversuchen und für das Protokoll gebraucht. Stimmt der Wert nicht, ist das Protokoll falsch oder die Begrenzung lässt sich umgehen. Wie Sie ihn prüfen, steht in [docs/deployment.md](https://github.com/mfreimueller/jide/blob/main/docs/deployment.md). |
| `LOGIN_PROVIDERS` | Anmeldemethoden für Lehrkräfte, durch Komma getrennt (Vorgabe `email`, der Anmelde-Link). |
| `AUDIT_RETENTION_DAYS` | Wie viele Tage das Sicherheitsprotokoll aufbewahrt wird (Vorgabe `180`). |

Beim Start spielt der Server die Datenbank-Änderungen selbst ein. Ein Update braucht keinen manuellen Schritt an der Datenbank.

## Lehrkräfte hinzufügen

Lehrkräfte-Konten gibt es nur, wenn Sie sie anlegen. Eine Anmeldung legt nie selbst ein Konto an. Auf dem Server:

```bash
npm run teacher:add -w backend -- anna@schule.example "Anna Berger"
```

Auf einem Uberspace-Server mit dem gebauten Server steht der Befehl in [docs/deployment.md](https://github.com/mfreimueller/jide/blob/main/docs/deployment.md). Der Befehl legt auch die Anmeldung per E-Mail für die Lehrkraft an. Wer sich anmeldet, ohne dass es ein Konto gibt, bekommt die Meldung, dass es kein J;DE-Konto gibt, und soll sich an Sie wenden.

### Weitere Anmeldemethoden

Der Anmelde-Link per E-Mail ist die eingebaute Methode. Weitere (zum Beispiel die Anmeldung der Schule über OIDC, SAML oder LDAP) lassen sich als Anmeldemethode (Provider) ergänzen. Das ist Entwicklungsarbeit: Es gibt noch keine fertige. Wie das geht, steht in der [Dokumentation des Servers](https://github.com/mfreimueller/jide/blob/main/backend/README.md) im Abschnitt „Anmeldung / login providers“.

## Sicherheitsprotokoll

Der Server schreibt wichtige Ereignisse in die Datenbank-Tabelle `audit_log`: Anmelde-Links, Anmeldungen und fehlgeschlagene Anmeldungen von Lehrkräften, Abmeldungen, gesperrte Anfragen (zu viele Versuche), zurückgesetzte Schüler-Codes sowie angelegte und widerrufene API-Schlüssel. Gespeichert werden Zeit, wer es war, die Adresse und eine kurze Angabe, aber nie Anmelde-Links, Codes oder Schlüssel. Nur Sie als Betreiber lesen das Protokoll direkt in der Datenbank. Es gibt dafür keine Seite im Lehrer-Web. Einträge, die älter als `AUDIT_RETENTION_DAYS` Tage sind, löscht der Server selbst.

Beispiel, fehlgeschlagene Lehrkräfte-Anmeldungen der letzten 7 Tage:

```sql
SELECT created_at, ip, detail FROM audit_log
WHERE event = 'teacher.login_failed' AND created_at > UTC_TIMESTAMP() - INTERVAL 7 DAY
ORDER BY id DESC;
```

Alle Ereignisse stehen in der [Dokumentation des Servers](https://github.com/mfreimueller/jide/blob/main/backend/README.md). Die Zeiten in der Tabelle sind UTC.

## Lokal ausprobieren

Zum Ausprobieren auf dem eigenen Rechner gibt es einen Entwicklungsmodus mit Docker. Siehe den Abschnitt „Entwicklung“ in der [README](https://github.com/mfreimueller/jide#entwicklung).

## Dieses Handbuch veröffentlichen

Das Handbuch liegt im Ordner `manual/` und ist mit VitePress gebaut. Ein Arbeitsablauf (`.github/workflows/manual.yml`) veröffentlicht es bei jeder Änderung auf GitHub Pages. Einmalig müssen Sie in den Einstellungen des Repositorys unter „Pages“ als Quelle „GitHub Actions“ wählen. Lokal sehen Sie es mit `npm run dev -w @jide/manual`.

Das Repository ist öffentlich. Tragen Sie darum nie echte Serveradressen, Zugangsdaten oder Schülerdaten in Dateien, Issues oder Pull Requests ein.
