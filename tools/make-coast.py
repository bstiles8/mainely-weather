"""Run python3 tools/make-coast.py with curl and Shapely 2 installed.
Only replace src/coast.js after verifying all listed nearshore zones.
Pass --observations to also print nearby observation readings for review.
"""
import argparse
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from shapely.affinity import scale
from shapely.geometry import Point, shape
from shapely.ops import polylabel

MD = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions'
NWS = 'https://api.weather.gov'
ZONES = 'ANZ050 ANZ051 ANZ052 ANZ150 ANZ151 ANZ152 ANZ153 ANZ154'.split()
ZONES += 'ANZ230 ANZ231 ANZ232 ANZ233 ANZ234 ANZ235 ANZ236 ANZ237 ANZ250 ANZ251 ANZ254 ANZ255 ANZ256'.split()


def get(url):
    time.sleep(.35)
    return json.loads(subprocess.check_output([
        'curl', '-fsS', '--max-time', '35', '--retry', '1', '-A',
        'mainely-weather-check (bstiles8.github.io)', url]))


def candidates(geometry):
    # Approximate east-west distance at 44 N. Maximize clearance from
    # islands and boundaries on the largest contiguous stretch of water.
    area = scale(shape(geometry).buffer(0), xfact=.72, origin=(0, 0))
    main = max(area.geoms, key=lambda g: g.area) if area.geom_type == 'MultiPolygon' else area
    center = polylabel(main, tolerance=.001)
    for i, j in [(0, 0), (0, -3), (-4, 0), (4, 0), (0, 3), (-3, -2), (3, -2),
                 (-3, 2), (3, 2), (0, -6), (-7, 0), (7, 0), (0, 6)]:
        lat, lon = round(center.y + j/100, 2), round(center.x/.72 + i/100, 2)
        if main.contains(Point(lon*.72, lat)):
            yield lat, lon


def marine(zone):
    url = f'{NWS}/zones/forecast/{zone}'
    geo = get(url)
    periods = get(url + '/forecast')['properties']['periods']
    if not periods or not all(p.get('detailedForecast') for p in periods):
        raise ValueError(f'No forecast text: {zone}')
    print(zone, len(periods), periods[0]['detailedForecast'][:70], flush=True)
    for lat, lon in candidates(geo['geometry']):
        xy = f'{lat:.2f},{lon:.2f}'
        try:
            p = get(f'{NWS}/points/{xy}')['properties']
            if p.get('type') != 'marine' or p.get('forecastZone', '').split('/')[-1] != zone:
                continue
            grid = get(p['forecastGridData'])['properties']
            waves = grid['waveHeight']['values']
            if any(v['value'] is not None for v in waves):
                print(zone, xy, p['forecastGridData'], len(waves), waves[0], flush=True)
                return [zone, geo['properties']['name'], lat, lon], p['observationStations']
        except (subprocess.CalledProcessError, KeyError, json.JSONDecodeError) as error:
            print(xy, error)
    raise ValueError(f'No verified wave point: {zone}')


def observations(stations):
    recent = {}
    for zone, url in stations.items():
        for station in get(url)['features'][:3]:
            s = station['properties']
            code = s['stationIdentifier']
            if code not in recent:
                try:
                    obs = get(f'{NWS}/stations/{code}/observations/latest')['properties']
                    recent[code] = (obs['timestamp'], obs['temperature']['value'], obs['windSpeed']['value'])
                except (subprocess.CalledProcessError, KeyError, json.JSONDecodeError):
                    recent[code] = 'unavailable'
            print(zone, code, ' '.join(s['name'].split()), s.get('provider'), recent[code], flush=True)


def array(name, rows):
    data = ',\n'.join(json.dumps(row, separators=(',', ':'), ensure_ascii=False) for row in rows)
    return f'const {name}=[\n{data}\n];\n'


def station_name(station):
    name, state = station['name'].strip(), station['state']
    if state and not name.upper().endswith(', ' + state):
        return name + ', ' + state
    return name


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--observations', action='store_true')
    args = parser.parse_args()
    tides = sorted([str(s['id']), station_name(s),
                    round(s['lat'], 4), round(s['lng'], 4)] for s in get(MD)['stations'])
    if not tides or len({row[0] for row in tides}) != len(tides):
        raise ValueError('Empty or duplicate tide stations')
    waters, stations = zip(*(marine(z) for z in ZONES))
    date = datetime.now(ZoneInfo('America/New_York')).date()
    header = (f'// Generated {date} by tools/make-coast.py from NOAA tide prediction stations\n'
              '// (all locations) and National Weather Service coastal zones in New England.\n'
              '// Each row is ID, name, latitude, longitude. Marine points are verified samples.\n')
    dest = Path(__file__).resolve().parents[1] / 'src' / 'coast.js'
    dest.write_text(header + array('TIDES', tides) + array('WATERS', waters), encoding='utf8')
    print(len(tides), len(waters), datetime.now(timezone.utc))
    if args.observations:
        observations(dict(zip(ZONES, stations)))
