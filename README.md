# Local Radar

A weather app for the phone. It opens to where you are and shows live radar over a map with a loop of the last hour, the conditions now, the next 12 hours, the week, and any weather warnings for that spot. Drag the map and tap "Weather for this spot" to check somewhere else.

On an iPhone, add it to the Home Screen (Share, then Add to Home Screen) and open it from that icon.

## Where the weather comes from

All of it is free United States government data, with no key and no account.

- Forecast, conditions and warnings: National Weather Service, https://api.weather.gov
- Radar: NOAA MRMS base reflectivity, https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows
- Map: U.S. Geological Survey, National Geospatial Program, https://basemap.nationalmap.gov

The forecast covers the United States. The radar covers the lower 48 states. The weather service has no forecast for spots on the water.

## What leaves the phone

Your location, rounded to two decimals (about half a mile), goes to the National Weather Service to get the forecast. The part of the map you look at goes to NOAA and USGS to get the pictures. The app's own files load from GitHub Pages. Nothing else is sent, and the page is set to refuse other connections. The last forecast and your spot are kept in the browser on the phone so the app can open with no signal.

## Build

    sh build.sh

The app is written to `site/`.

## Check

`node flows.mjs <url> chromium` (or `webkit`) walks the app at phone size in Playwright against a made-up weather service.

## Credits

- Leaflet 1.9.4, BSD 2-Clause License, (c) 2010-2023 Vladimir Agafonkin, (c) 2010-2011 CloudMade, https://leafletjs.com
- Lucide icons, ISC License, https://lucide.dev
- Atkinson Hyperlegible Next, SIL Open Font License 1.1, Braille Institute of America, https://www.brailleinstitute.org/freefont/

The app's own code has no open-source license.
