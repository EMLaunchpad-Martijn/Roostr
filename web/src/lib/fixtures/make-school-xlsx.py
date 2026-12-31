# Maakt het testbestand school.xlsx. Daarna opnieuw bewaard met LibreOffice:
#   python3 make-school-xlsx.py /tmp/school.xlsx && soffice --headless --convert-to xlsx --outdir . /tmp/school.xlsx
import datetime, sys
import openpyxl

wb = openpyxl.Workbook()
info = wb.active
info.title = "Info"
info["A1"] = "Schooljaar 2026-2027"
info["A2"] = "Opgemaakt door het secretariaat"

les = wb.create_sheet("Opdrachten 1ste graad")
les.append(["Vak", "Lkr", "Klas", "Uren", "Lokaal"])
les.append(["Wiskunde", "Peeters", "1A", 4, None])
les.append(["Wiskunde", "Peeters", "1B", 4, None])
les.append([None, None, None, None, None])
les.append(["Natuurwetenschappen", "Claes", "1A", 2, "Labo 1"])
les.append(["LO", "Willems", "1A + 1B", 2, "Sporthal"])
les.append(["Techniek", "Claes & Willems", "1B", 2.0, "Techniek"])
les.append(["Frans", "Dubois", "1A", "drie", None])

lkr = wb.create_sheet("Personeel")
lkr.append(["Naam", "Max per dag", "Dagen", "Eigen lokaal"])
lkr.append(["Peeters", 6, None, "A101"])
lkr.append(["Claes", None, 3, "Labo 1"])
lkr.append(["Willems", None, None, "Zolder"])

kl = wb.create_sheet("Klassen")
kl.append(["Klas", "Leerlingen"])
kl.append(["1A", 24])
kl.append(["1B", 22])

lok = wb.create_sheet("Lokalen")
lok.append(["Lokaal", "Soort", "Plaatsen"])
lok.append(["A101", "Klas", 28])
lok.append(["Labo 1", "Labo", 24])
lok.append(["Sporthal", "Sport", 60])
lok.append(["T1", "Technieklokaal", 24])

b = wb.create_sheet("Afwezigheden")
b.append(["Leerkracht", "Dag", "Lesuur", "Soort"])
b.append(["Claes", "Maandag", None, "Niet beschikbaar"])
b.append(["Peeters", "woe", 3, "liever niet"])
# Excel maakt van "1-2" een datum: 1 februari
b.append(["Willems", "Dinsdag", datetime.date(2026, 2, 1), None])
b["C4"].number_format = "d-mmm"
b.append(["Onbekend", "Dinsdag", 1, None])
wb.save(sys.argv[1])
