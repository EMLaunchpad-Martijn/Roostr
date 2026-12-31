# Maakt de testbestanden voor oude Excel-bestanden (.xls). Gemaakt met:
#   python3 make-xls.py /tmp/extra.xlsx && soffice --headless --convert-to xls --outdir . /tmp/extra.xlsx school.xlsx
#   printf "Klas;Uren\n1A;3\n" > /tmp/tiny.csv && soffice --headless --infilter="CSV:59,34,76" --convert-to xls --outdir . /tmp/tiny.csv
# extra.xls heeft genoeg teksten om over meerdere CONTINUE-records te lopen; tiny.xls staat in de ministroom.
import datetime, sys, openpyxl
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Véél tekst"
ws.append(["Naam", "Datum", "Uur", "Getal", "Waar", "Formule"])
for i in range(400):
    ws.append([f"Leerkracht {i} – Zoë Ńowak {'x' * (i % 17)}", datetime.date(2026, 9, 1) + datetime.timedelta(days=i % 30), datetime.time(8, 25), i * 1.5, i % 2 == 0, f'=A{i+2}&"!"' if i < 5 else i])
ws2 = wb.create_sheet("Leeg")
ws3 = wb.create_sheet("Klein")
ws3["A1"] = "Klas"; ws3["B1"] = "Leerlingen"; ws3["A2"] = "1A"; ws3["B2"] = 12; ws3["C5"] = -3.25; ws3["D5"] = 1234567
wb.save(sys.argv[1])
