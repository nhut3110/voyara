"""Usage: python3 scripts/generate-cities.py /path/to/cities5000.zip
Source: https://download.geonames.org/export/dump/cities5000.zip
GeoNames CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
"""
import sys,zipfile,json,pathlib
with zipfile.ZipFile(sys.argv[1]) as z:
 rows=[]
 for line in z.read('cities5000.txt').decode().splitlines():
  c=line.split('\t')
  rows.append([c[0],c[8],c[1],c[3],int(c[14] or 0),c[17]])
 rows.sort(key=lambda x:-x[4])
 pathlib.Path('src/server/catalog/cities.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')))
 print(f'{len(rows)} cities generated')
