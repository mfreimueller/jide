public class Konto {

    private String inhaber;
    private double stand;
    private static int anzahlKonten;

    public Konto(String inhaber) {
        this(inhaber, 0);
    }

    public Konto(String inhaber, double stand) {
        this.inhaber = inhaber;
        this.stand = stand;
        anzahlKonten++;
    }

    public void einzahlen(double betrag) {
        stand = stand + betrag;
    }

    /**
     * Hebt den Betrag ab. Der Stand darf nicht unter 0 fallen:
     * Dann wird eine IllegalArgumentException mit dem Text
     * "Der Stand darf nicht negativ werden." geworfen.
     */
    public void abheben(double betrag) {
        // Dein Code kommt hierher
    }

    public double getStand() {
        return stand;
    }

    public String getInhaber() {
        return inhaber;
    }

    public static int getAnzahlKonten() {
        return anzahlKonten;
    }
}
