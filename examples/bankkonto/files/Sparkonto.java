public class Sparkonto extends Konto {

    private double zinssatz;

    public Sparkonto(String inhaber, double stand, double zinssatz) {
        super(inhaber, stand);
        this.zinssatz = zinssatz;
    }

    public void zinsenGutschreiben() {
        einzahlen(getStand() * zinssatz);
    }
}
