# Mainely Weather

A weather app for the phone, made of cards you can turn on or off and put in your own order. It opens to where you are and shows:

- the conditions now, with dew point, barometer and visibility
- live radar over a map, with a loop of the last hour
- the next 12 hours and the week
- expected snow, rain and ice amounts
- wind and gusts hour by hour, in mph or knots
- the marine forecast for the nearest waters, and seas hour by hour for a spot on the water
- tide times and heights from the nearest NOAA station
- first light, sunrise, sunset, last light and the moon
- links to Maine snow, buoy, road, ice, trail and river pages (shown in Maine)

Drag the map and tap "Weather for this spot" to check somewhere else. Save up to eight places and switch between them with one tap.

On an iPhone, add it to the Home Screen (Share, then Add to Home Screen) and open it from that icon.

## Where the weather comes from

All of it is free United States government data, with no key and no account. The app is not made or endorsed by these agencies.

- Forecast, conditions, warnings, wind, seas, snow and rain amounts, marine forecast: National Weather Service, https://api.weather.gov
- Tide predictions: NOAA National Ocean Service, CO-OPS, https://api.tidesandcurrents.noaa.gov
- Radar: NOAA MRMS base reflectivity, https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows
- Map: Map services and data available from U.S. Geological Survey, National Geospatial Program, https://basemap.nationalmap.gov
- Sun and moon times are worked out on the phone (`src/sun.js`), checked against the U.S. Naval Observatory for 2026 and 2027.

The forecast covers the United States. The radar covers the lower 48 states. Tide stations cover the whole country. For a spot on land, the list of nearby waters covers Maine to Rhode Island; a spot on the water gets its own marine forecast anywhere the weather service has one. Ice thickness and trail conditions have no data feed, so they are links only. Not for navigation.

## What leaves the phone

Your location, rounded to two decimals (about half a mile), goes to the National Weather Service to get the forecast. The number of the nearest tide station goes to NOAA to get the tides. The part of the map you look at goes to NOAA and USGS to get the pictures. The app's own files load from the web host. Nothing else is sent, and the page is set to refuse other connections. The last forecast, your saved places and your card choices are kept in the browser on the phone so the app can open with no signal.

## Build

    sh build.sh

The app is written to `site/`.

`src/coast.js` (tide stations and marine forecast areas) is made by `python3 tools/make-coast.py`, which needs curl and Shapely. Run it again only to refresh the lists.

## Check

`node flows.mjs <url> chromium` (or `webkit`) walks the app at phone size in Playwright against a made-up weather service.

`node sun.test.mjs` checks the sun and moon times against U.S. Naval Observatory tables.

## Credits

- Leaflet 1.9.4, BSD 2-Clause License, (c) 2010-2023 Vladimir Agafonkin, (c) 2010-2011 CloudMade, https://leafletjs.com
- Lucide icons, ISC License, with some icons from Feather under the MIT License, https://lucide.dev
- Atkinson Hyperlegible Next, SIL Open Font License 1.1, Braille Institute of America, https://www.brailleinstitute.org/freefont/
- Barlow Condensed, SIL Open Font License 1.1, The Barlow Project Authors, https://github.com/jpt/barlow
- Archivo Black, SIL Open Font License 1.1, The Archivo Black Project Authors, https://github.com/Omnibus-Type/ArchivoBlack
- The lighthouse, lobster boat and moose prints and the app icon are original artwork made for this app.

The full license texts ship with the app in `licenses.txt`.

The app's own code has no open-source license.
