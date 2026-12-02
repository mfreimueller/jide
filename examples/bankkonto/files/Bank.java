import java.util.ArrayList;

public class Bank {

    private ArrayList<Konto> konten = new ArrayList<>();

    public void addKonto(Konto konto) {
        konten.add(konto);
    }

    public Konto getKonto(int i) {
        return konten.get(i);
    }

    public int getAnzahl() {
        return konten.size();
    }
}
