# Bankkonto

Die Klassen `Bank`, `Konto`, `Girokonto` und `Sparkonto` sind schon vorgegeben. `Girokonto` und `Sparkonto` erben von `Konto`. Es gibt kein Hauptprogramm: Du probierst die Klassen aus, indem du Objekte erzeugst und ihre Methoden aufrufst.

## Teil 1: Ausprobieren

1. Erzeuge ein `Konto`-Objekt, z. B. für `"Anna"` mit dem Stand `100`.
2. Rufe `einzahlen` auf und sieh dir mit `getStand` an, wie sich der Stand ändert.
3. Erzeuge noch ein Konto und rufe `Konto.getAnzahlKonten()` auf. Was fällt dir auf?

## Teil 2: `abheben` ergänzen

Ergänze in `Konto` die Methode `abheben(double betrag)`. Sie zieht den Betrag vom Stand ab.

Der Stand darf dabei **nicht unter 0** fallen. Wäre das der Fall, wirf eine `IllegalArgumentException` mit dem Text `Der Stand darf nicht negativ werden.` und ändere den Stand nicht.

```
Konto k = new Konto("Anna", 100);
k.abheben(30);     // Stand: 70
k.abheben(100);    // IllegalArgumentException
```

Die Methode wird auch für `Girokonto` und `Sparkonto` verwendet, weil diese von `Konto` erben.
