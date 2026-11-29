"""Read the official Infosiga archive and publish aggregate 250 m cells for 2025."""
import argparse
from collections import Counter
import csv
import io
import json
from pathlib import Path
import zipfile

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('archive', type=Path)
p.add_argument('output', type=Path)
a = p.parse_args()
cells = {}
ids = set()
total = located = 0
with zipfile.ZipFile(a.archive) as z, z.open('sinistros_2025-2026.csv') as data:
    for r in csv.DictReader(io.TextIOWrapper(data, encoding='cp1252'), delimiter=';'):
        if r['ano_sinistro'] != '2025' or r['cod_ibge'] not in ('3550308', '3550308.0'):
            continue
        if r['tipo_registro'] not in ('SINISTRO FATAL','SINISTRO NAO FATAL'):
            continue
        key = r['id_sinistro']
        if not key or key in ids:
            continue
        ids.add(key)
        total += 1
        try:
            lat, lng = [float(r[k].replace(',', '.')) for k in ('latitude','longitude')]
        except ValueError:
            continue
        if not (-24.02 <= lat <= -23.30 and -46.88 <= lng <= -46.33):
            continue
        located += 1
        # Equal-sized approximation at São Paulo's latitude; centers aren't exact crash locations.
        i, j = round(lat / .00225), round(lng / .00245)
        cell = cells.setdefault((i,j), [0,0,Counter()])
        cell[0] += 1
        cell[1] += r['tipo_registro'] == 'SINISTRO FATAL'
        road = r['logradouro'].strip()
        if len(road)>5 and road not in ('NAO DISPONIVEL','NAO INFORMADO','VIA PUBLICA'):
            cell[2][road] += 1

rows=[]
for (i,j), (count,fatal,roads) in sorted(cells.items()):
    if count < 3:
        continue
    roads = [name.title()[:100] for name,n in roads.most_common(2) if n>=2]
    rows.append([round(i*.00225,6),round(j*.00245,6),count,fatal,roads])
if total < 10000 or not 0 < located <= total or len(rows)<100:
    raise ValueError('Unexpected source coverage')
a.output.write_text(json.dumps({'year':2025,'coverage':'São Paulo (capital)','total':total,'geocoded':located,'cellMeters':250,'minCount':3,'shown':sum(r[2] for r in rows),'rows':rows},separators=(',',':'),ensure_ascii=False)+'\n')
