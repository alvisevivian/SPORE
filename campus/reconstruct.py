import argparse
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parents[1]
LONGITUDE, LATITUDE = 12.4300, 45.5654
EAST, NORTH = 78016.2, 111142.6
BBOX = (12.4220, 45.5627, 12.4379, 45.5693)
OSM_BUILDINGS = {
    1021831735: ("myp", "MYP School", 9.5, "school"),
    1021831734: ("school-annex", "School Annex", 6.5, "school"),
    1021831741: ("arena", "Sports Arena & Gym", 10, "arena"),
    1021831744: ("boarding", "Boarding Houses North", 9, "residential"),
    1021831745: ("boarding-south", "Boarding Houses South", 9, "residential"),
    1021831743: ("bistro", "AMOR Bistrò", 5.4, "glass"),
    1021831763: ("welcome", "Welcome Center", 5.8, "glass"),
    258461149: ("serra", "La Serra Restaurant", 5.5, "brick"),
    1368772066: ("vaia", "VAIA Building", 6.4, "brick"),
    258461151: ("casone", "Casone", 8.5, "brick"),
    258461434: ("silos", "Silos", 9, "brick"),
}
PITCHES = {1021831738:"Multipurpose Court",1021831739:"Tennis Courts",1021831740:"Basketball Court",
           1321485301:"Padel Court South",1321485310:"Padel Court North",1353192046:"Beach Volleyball West",
           1353192047:"Beach Volleyball East",1021831742:"BMX & Freestyle Park",1353319645:"Outdoor Gym"}


def metric(point):
    return [round((point[0] - LONGITUDE) * EAST, 2), round((LATITUDE - point[1]) * NORTH, 2)]


def geographic(point):
    return [round(LONGITUDE + point[0] / EAST, 7), round(LATITUDE - point[1] / NORTH, 7)]


def close(points):
    return points if points[0] == points[-1] else [*points, points[0]]


def base(kind, name, source, **properties):
    return dict(kind=kind, name=name, source=source, **properties)


def feature(kind, shape, points, properties, holes=()):
    projected = [geographic(point) for point in points]
    if shape == "Polygon":
        projected = [close(projected), *[close([geographic(point) for point in ring]) for ring in holes]]
    return {"type":"Feature","properties":{"kind":kind, **properties},"geometry":{"type":shape,"coordinates":projected}}


def axis_polygon(center, coordinates, angle=22):
    rad = math.radians(angle)
    c, s = math.cos(rad), math.sin(rad)
    return [[center[0]+x*c-z*s, center[1]+x*s+z*c] for x,z in coordinates]


def rectangle(center, width, length, angle=22):
    return axis_polygon(center,[(-width/2,-length/2),(width/2,-length/2),(width/2,length/2),(-width/2,length/2)], angle)


def ring(center, radius, count=48):
    return [[center[0]+radius*math.cos(i*math.tau/count), center[1]+radius*math.sin(i*math.tau/count)] for i in range(count)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("osm")
    args = parser.parse_args()
    osm = ET.parse(args.osm).getroot()
    nodes = {
        int(node.attrib["id"]):(float(node.attrib["lon"]), float(node.attrib["lat"])) for node in osm.findall("node")
    }
    output = []
    for way in osm.findall("way"):
        identifier = int(way.attrib["id"])
        tags = {tag.attrib["k"]:tag.attrib["v"] for tag in way.findall("tag")}
        points = [nodes.get(int(node.attrib["ref"])) for node in way.findall("nd")]
        if not points or None in points:
            continue
        coords = [metric(point) for point in points]
        center = [round(mean(axis),2) for axis in zip(*(coords[:-1] if coords[0] == coords[-1] else coords))]
        props = {"osmId":identifier,"source":"OpenStreetMap","anchor":center}
        property_name = tags.get("name")
        in_focus = -570 < center[0] < 560 and -340 < center[1] < 245
        if identifier in OSM_BUILDINGS:
            site, name, height, style = OSM_BUILDINGS[identifier]
            output.append(feature("building","Polygon",coords,dict(props,site=site,name=name,height=height,style=style)))
        elif identifier == 258461145:
            output.append(feature("campus","Polygon",coords,dict(props,name="H-FARM Campus")))
        elif identifier in PITCHES:
            sport = tags.get("sport","fitness")
            output.append(feature("pitch","Polygon",coords,dict(props,name=PITCHES[identifier],sport=sport,pickable=True)))
        elif tags.get("amenity") == "parking" and in_focus:
            site = "east-parking" if identifier == 1021831747 else "west-parking"
            output.append(feature("parking","Polygon",coords,dict(props,site=site,name="Campus Parking",pickable=True)))
        elif coords[0] == coords[-1] and (tags.get("natural") == "water" or tags.get("landuse") in {"farmland","grass","forest"}):
            kind = tags.get("landuse","water")
            output.append(feature(kind,"Polygon",coords,dict(props,name=property_name or kind)))
        elif "highway" in tags and tags["highway"] != "planned" and (in_focus or property_name):
            kind = {"footway":"path","cycleway":"path","pedestrian":"path","service":"drive"}.get(tags["highway"],"road")
            output.append(feature(kind,"LineString",coords,dict(props,name=property_name or kind,width={"path":2.4,"drive":4.3,"road":7.5}[kind])))
        elif tags.get("natural") == "tree_row" and in_focus:
            output.append(feature("tree-row","LineString",coords,dict(props,name="Tree row")))
        elif "waterway" in tags:
            width = 8 if tags["waterway"] == "canal" else 23
            output.append(feature("water-center","LineString",coords,dict(props,name=property_name or "Waterway",width=width)))
        elif "building" in tags and in_focus and coords[0] == coords[-1] and -310 < center[0] < -58 and 5 < center[1] < 175:
            output.append(feature("building","Polygon",coords,dict(props,name=property_name or "Historic campus building",height=4.5,style="brick")))
    source = "Original schematic geometry, located from official campus map and geographic references"
    def building(site, name, points, height, style, center, holes=()):
        output.append(feature("building","Polygon",points,base("building",name,source,site=site,height=height,style=style,anchor=center),holes))
    campus_shapes = [
        ("diploma","Diploma Programme",[-422,-56],22,151,-67,7.8,"glass"),
        ("hill","The Hill · Library & Auditorium",[-41,-89],201,37,22,9,"hill"),
        ("hq","H-FARM Headquarters",[-150,92],20,28,22,6,"brick"),
        ("consultancy","Consultancy Buildings",[-175,62],18,35,22,5.4,"brick"),
        ("entrepreneurship","Startup Village & Entrepreneurship Center",[-252,65],32,21,22,5.2,"residential"),
        ("observatory","Observatory",[-87,-20],11,10,9,5.2,"dome"),
        ("guest","Villa Annia Guest House",[-508,169],24,15,22,6.8,"brick"),
    ]
    for site,name,center,width,length,angle,height,style in campus_shapes:
        if site == "diploma":
            width,length,angle = 147,21,-66
        if site == "hill":
            points = axis_polygon(center,[(-100,-12),(-47,-16),(0,-9),(38,-17),(100,-11),(100,12),(36,17),(0,10),(-46,17),(-100,12)])
        elif site == "observatory":
            points = ring(center,6,24)
        else:
            points = rectangle(center,width,length,angle)
        building(site,name,points,height,style,center)
    center = [-252,-75]
    building("labs","Science Labs",ring(center,34),7,"labs",center,[ring(center,18)])
    center = [395,-89]
    primary_outline = [(round(46*math.cos(t*math.tau/48),2),round(44*math.sin(t*math.tau/48),2)) for t in range(48)]
    building("primary","EYU & PYP Programmes",axis_polygon(center,primary_outline),8.2,"school",center,[rectangle(center,30,31)])
    center = [-149,-249]
    cross = [(-54,-53),(-17,-53),(-17,-34),(18,-34),(18,-53),(53,-53),(53,-18),(33,-18),(33,19),(53,19),(53,55),(18,55),(18,34),(-18,34),(-18,55),(-54,55),(-54,19),(-34,19),(-34,-18),(-54,-18)]
    building("university","University Programme",axis_polygon(center,cross),10.2,"school",center,[rectangle(center,50,48)])
    for site,name,center,width,length,color in [
        ("football-west","Football Field West",[-184,-42],58,95,"soccer"),
        ("football-east","Football Field East",[20,108],58,94,"soccer"),
        ("rugby","Rugby Field",[101,243],60,94,"rugby"),
        ("cyclocross","Cyclocross Course",[227,-97],48,58,"cycling"),
        ("dp-court","Diploma Basketball Court",[-445,-53],16,29,"basketball"),
        ("forest","Student’s Forest",[-251,-143],48,88,"wood"),
        ("campus-lawn","Central Lawn",[69,-43],84,75,"grass"),
    ]:
        kind = {"wood":"grove","grass":"lawn"}.get(color,"pitch")
        output.append(feature(kind,"Polygon",rectangle(center,width,length),base(kind,name,source,site=site,anchor=center,sport=color,pickable=True)))
    extent = [-565,-320,560,278]
    payload = {"type":"FeatureCollection","spore":{"origin":[LONGITUDE,LATITUDE],"scale":[EAST,NORTH],"extent":extent,"bbox":BBOX},"features":output}
    (ROOT/"assets/campus.geojson").write_text(json.dumps(payload,ensure_ascii=False,separators=(",",":"))+"\n")
    print(f"{len(output)} campus features exported")


if __name__ == "__main__":
    main()
