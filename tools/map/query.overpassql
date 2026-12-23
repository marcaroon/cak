[out:json][timeout:60][bbox:-7.2760,112.7280,-7.2450,112.7520];
(
  way["highway"];
  way["building"];
  relation["building"];
  way["natural"="water"];
  way["waterway"];
  way["leisure"];
  way["landuse"="grass"];
  way["railway"="rail"];
  node["highway"~"^(traffic_signals|crossing|street_lamp|bus_stop)$"];
  node["natural"="tree"];
  node["historic"];
  relation["type"="restriction"];
);
out body;
>;
out skel qt;
