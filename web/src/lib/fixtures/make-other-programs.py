"""Maakt de voorbeeldbestanden uit andere roosterprogramma's voor de tests.

  python3 src/lib/fixtures/make-other-programs.py

- untis/GPU00x.TXT: DIF-bestanden zoals Untis ze exporteert (komma's, tekst tussen
  aanhalingstekens, tekenset van Windows). De volgorde van de velden volgt de handleiding
  van Untis; de school is verzonnen.
- asc.xml: een export "aSc Timetables XML" van dezelfde soort school.
"""
from pathlib import Path

here = Path(__file__).parent


def dif(fields: dict[int, object], width: int) -> str:
    """Eén regel: veld 1 staat vooraan; tekst tussen aanhalingstekens, getallen zonder."""
    cells = []
    for n in range(1, width + 1):
        value = fields.get(n, "")
        cells.append(str(value) if isinstance(value, (int, float)) else (f'"{value}"' if value != "" else ""))
    return ",".join(cells)


def write(name: str, lines: list[str]) -> None:
    (here / "untis" / name).write_bytes(("\r\n".join(lines) + "\r\n").encode("cp1252"))


# Lokalen: 1 afkorting, 2 naam, 3 uitwijklokaal, 8 plaatsen.
write("GPU005.TXT", [
    dif({1: "A101", 2: "Lokaal A101", 8: 28}, 17),
    dif({1: "A102", 2: "Lokaal A102", 8: 28}, 17),
    dif({1: "LAB1", 2: "Labo 1", 3: "LAB2", 8: 24}, 17),
    dif({1: "LAB2", 2: "Labo 2", 3: "LAB1", 8: 24}, 17),
    dif({1: "SPH", 2: "Sporthal", 8: 60}, 17),
])

# Klassen: 1 afkorting, 2 naam, 4 lokaal, 8 max. lesuren per dag, 17 meisjes, 18 jongens.
write("GPU003.TXT", [
    dif({1: "1A", 2: "Klas 1A", 4: "A101", 8: 7, 17: 12, 18: 12}, 30),
    dif({1: "1B", 2: "Klas 1B", 4: "A102", 17: 11, 18: 11}, 30),
])

# Leerkrachten: 1 afkorting, 2 naam, 5 eigen lokaal, 9 max. lesuren per dag, 29 voornaam.
write("GPU004.TXT", [
    dif({1: "PEE", 2: "Peeters", 5: "A101", 9: 6, 29: "An"}, 42),
    dif({1: "JAN", 2: "Janssens", 29: "Bart"}, 42),
    dif({1: "CLA", 2: "Claes", 5: "LAB1", 29: "Carine"}, 42),
    dif({1: "WIL", 2: "Willems", 29: "Dirk"}, 42),
    dif({1: "DUB", 2: "Dubois", 29: "Élise"}, 42),
])

# Vakken: 1 afkorting, 2 naam, 4 vaklokaal.
write("GPU006.TXT", [
    dif({1: "WI", 2: "Wiskunde"}, 21),
    dif({1: "NE", 2: "Nederlands"}, 21),
    dif({1: "NW", 2: "Natuurwetenschappen", 4: "LAB1"}, 21),
    dif({1: "LO", 2: "Lichamelijke opvoeding"}, 21),
    dif({1: "FR", 2: "Frans"}, 21),
    dif({1: "RKG", 2: "Godsdienst"}, 21),
    dif({1: "NCZ", 2: "Zedenleer"}, 21),
])


def les(number: int, hours: float, klas: str, teacher: str, subject: str, **extra: object) -> str:
    fields: dict[int, object] = {1: number, 2: hours, 3: hours, 4: hours, 5: klas, 6: teacher, 7: subject}
    names = {"room": 8, "students": 10, "group": 12, "start": 15, "end": 16, "home": 20, "min_double": 28, "max_double": 29, "block": 30}
    for key, value in extra.items():
        fields[names[key]] = value
    return dif(fields, 43)


# Lessen: een regel per klas, en bij een koppeling een regel per leerkracht.
write("GPU002.TXT", [
    les(1, 4, "1A", "PEE", "WI", home="A101"),
    les(2, 4, "1B", "PEE", "WI", home="A102"),
    les(3, 5, "1A", "JAN", "NE", home="A101", min_double=1, max_double=1),
    les(4, 2, "1A", "CLA", "NW", block=2),
    les(5, 2, "1A", "WIL", "LO", room="SPH", students=46),
    les(5, 2, "1B", "WIL", "LO", room="SPH", students=46),
    les(6, 2, "1A", "JAN", "RKG"),
    les(6, 2, "1B", "JAN", "RKG"),
    les(6, 2, "1A", "DUB", "NCZ"),
    les(6, 2, "1B", "DUB", "NCZ"),
    les(7, 3, "1A", "DUB", "FR", start="20260901", end="20270131"),
    les(8, 3, "1B", "", "FR"),
    les(9, 0, "1B", "JAN", "NE"),
])

# Tijdwensen: afkorting, soort, dag, lesuur, wens.
wishes = [f'"CLA","T",1,{p},-3' for p in range(1, 7)]
wishes += ['"DUB","T",3,1,-2', '"DUB","T",3,2,-1', '"PEE","T",5,6,3', '"1A","C",3,5,-3']
write("GPU016.TXT", wishes)

# Het rooster zelf: lesnummer, klas, leerkracht, vak, lokaal, dag, lesuur. Een regel per klas en per leerkracht.
# Een rooster dat klopt met de gegevens hierboven (berekend met Roostr), zodat de test het zonder botsingen overneemt.
write("GPU001.TXT", [
    '5,"1A","WIL","LO","SPH",1,1',
    '5,"1B","WIL","LO","SPH",1,1',
    '6,"1A","DUB","NCZ","A101",1,2',
    '6,"1B","DUB","NCZ","A101",1,2',
    '6,"1A","JAN","RKG","A102",1,2',
    '6,"1B","JAN","RKG","A102",1,2',
    '2,"1B","PEE","WI","A101",1,3',
    '5,"1A","WIL","LO","SPH",2,1',
    '5,"1B","WIL","LO","SPH",2,1',
    '6,"1A","DUB","NCZ","A101",2,2',
    '6,"1B","DUB","NCZ","A101",2,2',
    '6,"1A","JAN","RKG","A102",2,2',
    '6,"1B","JAN","RKG","A102",2,2',
    '3,"1A","JAN","NE","A101",2,3',
    '2,"1B","PEE","WI","A102",2,3',
    '1,"1A","PEE","WI","A101",2,4',
    '3,"1A","JAN","NE","A101",3,1',
    '3,"1A","JAN","NE","A101",3,2',
    '1,"1A","PEE","WI","A101",3,3',
    '7,"1A","DUB","FR","A101",3,4',
    '2,"1B","PEE","WI","A101",4,1',
    '4,"1A","CLA","NW","LAB1",4,1',
    '2,"1B","PEE","WI","A101",4,2',
    '4,"1A","CLA","NW","LAB1",4,2',
    '1,"1A","PEE","WI","A101",4,3',
    '3,"1A","JAN","NE","A101",4,4',
    '7,"1A","DUB","FR","A101",4,5',
    '3,"1A","JAN","NE","A101",5,1',
    '7,"1A","DUB","FR","A101",5,2',
    '1,"1A","PEE","WI","A101",5,3',
])

(here / "asc.xml").write_text(
    """<?xml version="1.0" encoding="UTF-8"?>
<timetable ascttversion="2026.6.3" importtype="database" displayname="aSc Timetables 2012 XML">
   <periods options="canadd,export:silent" columns="period,name,short,starttime,endtime">
      <period name="1" short="1" period="1" starttime="8:25" endtime="9:15"/>
      <period name="2" short="2" period="2" starttime="9:15" endtime="10:05"/>
      <period name="3" short="3" period="3" starttime="10:20" endtime="11:10"/>
      <period name="4" short="4" period="4" starttime="11:10" endtime="12:00"/>
      <period name="5" short="5" period="5" starttime="13:00" endtime="13:50"/>
      <period name="6" short="6" period="6" starttime="13:50" endtime="14:40"/>
      <period name="7" short="7" period="7" starttime="14:55" endtime="15:45"/>
   </periods>
   <daysdefs options="canadd,export:silent" columns="id,days,name,short">
      <daysdef id="D0" name="Elke dag" short="X" days="10000,01000,00100,00010,00001"/>
      <daysdef id="D1" name="Maandag" short="Ma" days="10000"/>
   </daysdefs>
   <weeksdefs options="canadd,export:silent" columns="id,weeks,name,short">
      <weeksdef id="W0" name="Alle weken" short="Alle" weeks="11"/>
      <weeksdef id="WA" name="Week A" short="A" weeks="10"/>
      <weeksdef id="WB" name="Week B" short="B" weeks="01"/>
   </weeksdefs>
   <subjects options="canadd,export:silent" columns="id,name,short,partner_id">
      <subject id="S1" name="Wiskunde" short="WI" partner_id=""/>
      <subject id="S2" name="Nederlands" short="NE" partner_id=""/>
      <subject id="S3" name="Lichamelijke opvoeding" short="LO" partner_id=""/>
      <subject id="S4" name="Aardrijkskunde" short="AK" partner_id=""/>
      <subject id="S5" name="Geschiedenis" short="GS" partner_id=""/>
      <subject id="S6" name="Natuurwetenschappen" short="NW" partner_id=""/>
      <subject id="S7" name="Mens &amp; samenleving" short="MS" partner_id=""/>
   </subjects>
   <teachers options="canadd,export:silent" columns="id,name,short,gender,color,email,mobile,partner_id,firstname,lastname">
      <teacher id="T1" name="An Peeters" short="PEE" gender="F" color="#FF0000" email="" mobile="" partner_id="" firstname="An" lastname="Peeters"/>
      <teacher id="T2" name="Bart Janssens" short="JAN" gender="M" color="#00FF00" email="" mobile="" partner_id="" firstname="Bart" lastname="Janssens"/>
      <teacher id="T3" name="Carine Claes" short="CLA" gender="F" color="#0000FF" email="" mobile="" partner_id="" firstname="Carine" lastname="Claes"/>
      <teacher id="T4" name="Dirk Willems" short="WIL" gender="M" color="#FFFF00" email="" mobile="" partner_id="" firstname="Dirk" lastname="Willems"/>
      <teacher id="T5" name="Élise Dubois" short="DUB" gender="F" color="#FF00FF" email="" mobile="" partner_id="" firstname="Élise" lastname="Dubois"/>
   </teachers>
   <buildings options="canadd,export:silent" columns="id,name,partner_id">
      <building id="B1" name="Campus Noord" partner_id=""/>
      <building id="B2" name="Campus Zuid" partner_id=""/>
   </buildings>
   <classrooms options="canadd,export:silent" columns="id,name,short,capacity,buildingid,partner_id">
      <classroom id="R1" name="A101" short="A101" capacity="28" buildingid="B1" partner_id=""/>
      <classroom id="R2" name="A102" short="A102" capacity="28" buildingid="B1" partner_id=""/>
      <classroom id="R3" name="Labo 1" short="LAB1" capacity="24" buildingid="B1" partner_id=""/>
      <classroom id="R4" name="Labo 2" short="LAB2" capacity="24" buildingid="B1" partner_id=""/>
      <classroom id="R5" name="Sporthal" short="SPH" capacity="*" buildingid="B2" partner_id=""/>
      <classroom id="R6" name="Turnzaal" short="TZ" capacity="30" buildingid="B2" partner_id=""/>
   </classrooms>
   <grades options="canadd,export:silent" columns="grade,name,short">
      <grade name="Eerste jaar" short="1" grade="1"/>
   </grades>
   <classes options="canadd,export:silent" columns="id,name,short,classroomids,teacherid,grade,partner_id">
      <class id="C1" name="1A" short="1A" teacherid="T1" classroomids="R1" grade="1" partner_id=""/>
      <class id="C2" name="1B" short="1B" teacherid="T2" classroomids="R2" grade="1" partner_id=""/>
   </classes>
   <groups options="canadd,export:silent" columns="id,classid,name,entireclass,divisiontag,studentcount,studentids">
      <group id="G1" name="Hele klas" classid="C1" studentids="" entireclass="1" divisiontag="0" studentcount="24"/>
      <group id="G2" name="Jongens" classid="C1" studentids="" entireclass="0" divisiontag="1" studentcount="13"/>
      <group id="G3" name="Meisjes" classid="C1" studentids="" entireclass="0" divisiontag="1" studentcount="11"/>
      <group id="G4" name="Hele klas" classid="C2" studentids="" entireclass="1" divisiontag="0" studentcount="22"/>
   </groups>
   <lessons options="canadd,export:silent" columns="id,subjectid,classids,groupids,teacherids,classroomids,periodspercard,periodsperweek,daysdefid,weeksdefid,termsdefid,seminargroup,capacity,partner_id">
      <lesson id="L1" classids="C1" subjectid="S1" periodspercard="1" periodsperweek="4.0" teacherids="T1" classroomids="" groupids="G1" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D0" partner_id=""/>
      <lesson id="L2" classids="C1" subjectid="S2" periodspercard="1" periodsperweek="3.0" teacherids="T2" classroomids="" groupids="G1" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D0" partner_id=""/>
      <lesson id="L3" classids="C1" subjectid="S2" periodspercard="2" periodsperweek="2.0" teacherids="T2" classroomids="" groupids="G1" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D0" partner_id=""/>
      <lesson id="L4" classids="C1" subjectid="S3" periodspercard="2" periodsperweek="2.0" teacherids="T4" classroomids="R5" groupids="G2" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D0" partner_id=""/>
      <lesson id="L5" classids="C1" subjectid="S3" periodspercard="2" periodsperweek="2.0" teacherids="T3" classroomids="R6" groupids="G3" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D0" partner_id=""/>
      <lesson id="L6" classids="C2" subjectid="S4" periodspercard="1" periodsperweek="1.0" teacherids="T5" classroomids="" groupids="G4" capacity="*" seminargroup="" termsdefid="" weeksdefid="WA" daysdefid="D0" partner_id=""/>
      <lesson id="L7" classids="C2" subjectid="S5" periodspercard="1" periodsperweek="1.0" teacherids="T2" classroomids="" groupids="G4" capacity="*" seminargroup="" termsdefid="" weeksdefid="WB" daysdefid="D0" partner_id=""/>
      <lesson id="L8" classids="C1" subjectid="S6" periodspercard="1" periodsperweek="2.0" teacherids="T3" classroomids="R3,R4" groupids="G1" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D0" partner_id=""/>
      <lesson id="L9" classids="C2" subjectid="S7" periodspercard="1" periodsperweek="1.0" teacherids="T5,T2" classroomids="" groupids="G4" capacity="*" seminargroup="" termsdefid="" weeksdefid="W0" daysdefid="D1" partner_id=""/>
   </lessons>
   <cards options="canadd,export:silent" columns="lessonid,period,days,weeks,terms,classroomids">
      <card lessonid="L1" classroomids="R1" period="2" weeks="11" terms="1" days="10000"/>
      <card lessonid="L1" classroomids="R1" period="4" weeks="11" terms="1" days="01000"/>
      <card lessonid="L1" classroomids="R1" period="1" weeks="11" terms="1" days="00100"/>
      <card lessonid="L1" classroomids="R1" period="1" weeks="11" terms="1" days="00001"/>
      <card lessonid="L3" classroomids="R1" period="2" weeks="11" terms="1" days="01000"/>
      <card lessonid="L2" classroomids="R1" period="1" weeks="11" terms="1" days="10000"/>
      <card lessonid="L2" classroomids="R1" period="2" weeks="11" terms="1" days="00100"/>
      <card lessonid="L2" classroomids="R1" period="2" weeks="11" terms="1" days="00001"/>
      <card lessonid="L4" classroomids="R5" period="1" weeks="11" terms="1" days="00010"/>
      <card lessonid="L5" classroomids="R6" period="1" weeks="11" terms="1" days="00010"/>
      <card lessonid="L6" classroomids="R2" period="2" weeks="10" terms="1" days="00100"/>
      <card lessonid="L7" classroomids="R2" period="1" weeks="01" terms="1" days="01000"/>
      <card lessonid="L8" classroomids="R3" period="1" weeks="11" terms="1" days="01000"/>
      <card lessonid="L8" classroomids="R3" period="3" weeks="11" terms="1" days="00100"/>
      <card lessonid="L9" classroomids="R2" period="1" weeks="11" terms="1" days="00100"/>
   </cards>
</timetable>
""",
    encoding="utf-8",
)
