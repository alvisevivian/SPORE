# Campus reconstruction

The demo is centred on H-FARM Campus, Via Adriano Olivetti 1, 31056 Roncade (TV), Italy. The overview includes the developed campus, the approach roads and part of the Sile corridor. The school outline in OpenStreetMap represents an approximate mapped campus boundary. It is not a cadastral boundary or a statement about institutional property.

## Sources and coordinate system

1. The [official H-FARM Business School campus plan on page 3](https://www.bs.h-farm.com/wp-content/uploads/2025/09/092025_bs-hfarm-catalogo_OpenPrograms.pdf#page=3) identifies school, university, residential, sports and business facilities.
2. The [OpenStreetMap API export](https://api.openstreetmap.org/api/0.6/map?bbox=12.4220,45.5627,12.4379,45.5693) provides geometry for mapped buildings, footways, roads, sports, parking, vegetation and water. Via Sile and Via Adriano Olivetti tie the main site to the wider network. Via Elena Lucrezia Cornaro is visible in the greater approach geography to the northeast outside the primary developed extent.
3. [RSHP’s H-FARM project](https://rshp.com/projects/education/h-farm/) documents The Hill’s 9 m height, glass elevations, public roof and path connections. The [Ministry of Culture entry](https://censimentoarchitetturecontemporanee.cultura.gov.it/scheda-opera?id=4763) and [H-FARM College campus page](https://college.h-farm.com/en/campus-college-h-farm/) provide architectural and contextual checks. The [school directions](https://schools.h-farm.com/en/venice/find-us/) and [H-FARM directions](https://www.h-farm.com/it/raggiungere-campus) confirm the campus identity and location.
4. The [Veneto Geoportal](https://idt2.regione.veneto.it/) was consulted as a potential vector source. No regional layer is redistributed. A visual check against Esri World Imagery helped identify large positional discrepancies between the schematic and the site. No imagery, textured mesh or map tiles are bundled.

`assets/campus.geojson` stores longitude and latitude in WGS84 and identifies each feature’s source. Local coordinates are easting `x` and southing `z`, in metres, relative to 12.4300° E and 45.5654° N. At this latitude the scene uses 78,016.2 m per degree longitude and 111,142.6 m per degree latitude. The approximation is suitable over the scene’s roughly 1.1 km width. North is up in top view and for the 2D fallback.

## Working with campus coordinates

Virtual sensor positions are represented in the local metre-based scene rather than directly as longitude/latitude. To convert a local point to WGS84, the API uses:

```text
longitude = 12.4300 + x / 78016.2
latitude  = 45.5654 - z / 111142.6
```

The inverse transform uses the same fixed scale factors. Positive x points east and positive z points south; the signs matter when moving a virtual sensor. For example, a point 78.0162 m east and 111.1426 m north of the origin corresponds approximately to 12.4310° E, 45.5664° N (x = 78.0162, z = −111.1426). These are illustrative coordinates, not a sensor installation.

When adapting the reconstruction, verify:

- Known landmarks and the river remain in the correct relative positions.
- Top view and the 2D fallback agree on north and on sensor locations.
- Geographic source identifiers and attribution survive regeneration.
- New locations remain inside the simulation bounds (x: −565 to 560 m, z: −320 to 278 m).
- Changes to geographic geometry are not described as new environmental measurements.

The sensor placement controls only modify the local virtual network. The rendered scene and heatmap are not a substitute for surveyed geometry, calibrated measurements or a dispersion model.

## Reliability by feature

| Feature | Geographic basis | Architectural treatment |
| --- | --- | --- |
| MYP, Welcome Center, sports arena, two boarding buildings, AMOR Bistrò, La Serra and VAIA | OpenStreetMap polygons with function names cross-checked against the official plan | Approximate heights, façade detail and glazing |
| EYU/PYP and Science Labs | Original plan-based approximations with georeferenced placement and visual alignment | Circular outlines with square and circular courtyards, respectively |
| University and Diploma Programme | Original approximations aligned with the campus plan and visual checks | Angular university footprint with courtyard, elongated Diploma wing and estimated roofs |
| The Hill, library and auditorium | One footprint and procedural model for the shared complex | Ramped roof profile and glass elevations based on RSHP, with schematic proportions |
| Student’s Forest, observatory, football, rugby and cyclocross | Original plan-based approximations | Approximate limits, planting and markings |
| Sports courts, BMX/freestyle area, parking, roads, paths and river | Mapped OSM polygons/lines where tagged | Generated markings, parking stalls, river surface and vegetation |
| Startup village, entrepreneurship centre, HQ, consultancy and guest house | Approximate campus-plan anchors | Simplified original volumes and local mapped context |

Before bundling, the landmark arrangement was compared in plan view with the OSM export and campus plan. OSM features retain original identifiers. The initial virtual devices are offsets from campus anchors. They represent suggested demo positions and have no association with deployed hardware.

## Rebuild and attribution

Download an OSM XML snapshot for the bounding box above, then run `python campus/reconstruct.py campus-source.osm`. Rebuilding with a newer snapshot can change OSM geometry. The approximation inputs and mapping decisions live in that script.

OpenStreetMap data © OpenStreetMap contributors, available under the [Open Database Licence (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/). The bundled geographic database is distributed under ODbL 1.0, with [attribution](https://www.openstreetmap.org/copyright) in the map. The official plan and architectural photography were references and are not distributed. Architecture and surface-rendering assets were generated from the source code.
