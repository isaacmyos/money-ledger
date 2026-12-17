// Every place with a budgets place file. Add a place here after its file passes the checks
// (docs/budgets-adding-a-place.md).
import type { PlaceBudgetSpec } from "./lib/place.ts";
import { MINNEAPOLIS } from "./mn-minneapolis/2743000.ts";
import { EL_PASO } from "./tx-el-paso/4824000.ts";
import { MINNESOTA } from "./mn/27.ts";
import { NEW_YORK } from "./ny/36.ts";
import { CALIFORNIA } from "./ca/06.ts";
import { TEXAS } from "./tx/48.ts";
import { CONNECTICUT } from "./ct/09.ts";
import { FLORIDA } from "./fl/12.ts";
import { PENNSYLVANIA } from "./pa/42.ts";
import { OHIO } from "./oh/39.ts";
import { GEORGIA } from "./ga/13.ts";
import { ILLINOIS } from "./il/17.ts";
import { MICHIGAN } from "./mi/26.ts";
import { WASHINGTON } from "./wa/53.ts";
import { NORTH_CAROLINA } from "./nc/37.ts";
import { NEW_JERSEY } from "./nj/34.ts";
import { MASSACHUSETTS } from "./ma/25.ts";
import { VIRGINIA } from "./va/51.ts";
import { ARIZONA } from "./az/04.ts";
import { MARYLAND } from "./md/24.ts";
import { COLORADO } from "./co/08.ts";
import { INDIANA } from "./in/18.ts";
import { NEW_YORK_CITY } from "./ny-new-york-city/3651000.ts";
import { SAN_FRANCISCO } from "./ca-san-francisco/0667000.ts";
import { CHICAGO } from "./il-chicago/1714000.ts";
import { LOS_ANGELES } from "./ca-los-angeles/0644000.ts";
import { HOUSTON } from "./tx-houston/4835000.ts";
import { WISCONSIN } from "./wi/55.ts";
import { AUSTIN } from "./tx-austin/4805000.ts";
import { SEATTLE } from "./wa-seattle/5363000.ts";
import { DALLAS } from "./tx-dallas/4819000.ts";
import { NASHVILLE_DAVIDSON } from "./tn-nashville/4752004.ts";
import { NEBRASKA } from "./ne/31.ts";
import { NEVADA } from "./nv/32.ts";
import { SAN_DIEGO } from "./ca-san-diego/0666000.ts";
import { SACRAMENTO } from "./ca-sacramento/0664000.ts";
import { HONOLULU } from "./hi-honolulu/1517000.ts";
import { ALABAMA } from "./al/01.ts";
import { DENVER } from "./co-denver/0820000.ts";
import { KENTUCKY } from "./ky/21.ts";
import { HAWAII } from "./hi/15.ts";
import { LOUISIANA } from "./la/22.ts";
import { JACKSONVILLE } from "./fl-jacksonville/1235000.ts";
import { PHOENIX } from "./az-phoenix/0455000.ts";
import { IDAHO } from "./id/16.ts";
import { IOWA } from "./ia/19.ts";
import { FRESNO } from "./ca-fresno/0627000.ts";
import { SOUTH_CAROLINA } from "./sc/45.ts";
import { TENNESSEE } from "./tn/47.ts";
import { UTAH } from "./ut/49.ts";
import { WEST_VIRGINIA } from "./wv/54.ts";
import { RHODE_ISLAND } from "./ri/44.ts";
import { MISSISSIPPI } from "./ms/28.ts";
import { BRIDGEPORT } from "./ct-bridgeport/0908000.ts";
import { LITTLE_ROCK } from "./ar-little-rock/0541000.ts";
import { DISTRICT_OF_COLUMBIA } from "./dc/11.ts";
import { KANSAS } from "./ks/20.ts";
import { MONTANA } from "./mt/30.ts";
import { CHARLOTTE } from "./nc-charlotte/3712000.ts";
import { DELAWARE } from "./de/10.ts";
import { BOSTON } from "./ma-boston/2507000.ts";
import { BALTIMORE } from "./md-baltimore/2404000.ts";
import { PHILADELPHIA } from "./pa-philadelphia/4260000.ts";
import { RALEIGH } from "./nc-raleigh/3755000.ts";
import { NEW_MEXICO } from "./nm/35.ts";
import { KANSAS_CITY } from "./mo-kansas-city/2938000.ts";
import { LAS_VEGAS } from "./nv-las-vegas/3240000.ts";
import { MAINE } from "./me/23.ts";
import { PROVIDENCE } from "./ri-providence/4459000.ts";
import { SALT_LAKE_CITY } from "./ut-salt-lake-city/4967000.ts";
import { SOUTH_DAKOTA } from "./sd/46.ts";
import { MISSOURI } from "./mo/29.ts";
import { WYOMING } from "./wy/56.ts";
import { OKLAHOMA } from "./ok/40.ts";
import { OREGON } from "./or/41.ts";
import { NORTH_DAKOTA } from "./nd/38.ts";
import { PORTLAND } from "./or-portland/4159000.ts";
import { INDIANAPOLIS } from "./in-indianapolis/1836000.ts";
import { ALBUQUERQUE } from "./nm-albuquerque/3502000.ts";
import { DES_MOINES } from "./ia-des-moines/1921000.ts";
import { CHARLESTON_SC } from "./sc-charleston/4513330.ts";
import { NEW_ORLEANS } from "./la-new-orleans/2255000.ts";
import { VIRGINIA_BEACH } from "./va-virginia-beach/5182000.ts";
import { BOISE } from "./id-boise/1608830.ts";
import { COLUMBUS } from "./oh-columbus/3918000.ts";
import { MEMPHIS } from "./tn-memphis/4748000.ts";
import { FORT_WORTH } from "./tx-fort-worth/4827000.ts";
import { OKLAHOMA_CITY } from "./ok-oklahoma-city/4055000.ts";
import { TUCSON } from "./az-tucson/0477000.ts";
import { MESA } from "./az-mesa/0446000.ts";
import { SIOUX_FALLS } from "./sd-sioux-falls/4659020.ts";
import { FARGO } from "./nd-fargo/3825700.ts";
import { BURLINGTON } from "./vt-burlington/5010675.ts";
import { BILLINGS } from "./mt-billings/3006550.ts";
import { PORTLAND_ME } from "./me-portland/2360545.ts";
import { JACKSON_MS } from "./ms-jackson/2836000.ts";
import { CHEYENNE } from "./wy-cheyenne/5613900.ts";
import { ARKANSAS } from "./ar/05.ts";
import { CHARLESTON_WV } from "./wv-charleston/5414600.ts";
import { ALASKA } from "./ak/02.ts";

export const PLACES: PlaceBudgetSpec[] = [
  MINNEAPOLIS,
  EL_PASO,
  MINNESOTA,
  NEW_YORK,
  CALIFORNIA,
  TEXAS,
  CONNECTICUT,
  FLORIDA,
  PENNSYLVANIA,
  OHIO,
  GEORGIA,
  ILLINOIS,
  MICHIGAN,
  NORTH_CAROLINA,
  WASHINGTON,
  VIRGINIA,
  MASSACHUSETTS,
  NEW_JERSEY,
  ARIZONA,
  MARYLAND,
  COLORADO,
  INDIANA,
  NEW_YORK_CITY,
  SAN_FRANCISCO,
  CHICAGO,
  LOS_ANGELES,
  HOUSTON,
  WISCONSIN,
  AUSTIN,
  SEATTLE,
  DALLAS,
  NASHVILLE_DAVIDSON,
  NEBRASKA,
  SAN_DIEGO,
  SACRAMENTO,
  HAWAII,
  NEVADA,
  HONOLULU,
  ALABAMA,
  DENVER,
  KENTUCKY,
  LOUISIANA,
  JACKSONVILLE,
  PHOENIX,
  IDAHO,
  IOWA,
  FRESNO,
  SOUTH_CAROLINA,
  TENNESSEE,
  UTAH,
  WEST_VIRGINIA,
  RHODE_ISLAND,
  MISSISSIPPI,
  BRIDGEPORT,
  LITTLE_ROCK,
  DISTRICT_OF_COLUMBIA,
  KANSAS,
  MONTANA,
  CHARLOTTE,
  DELAWARE,
  BOSTON,
  BALTIMORE,
  PHILADELPHIA,
  NEW_MEXICO,
  RALEIGH,
  KANSAS_CITY,
  LAS_VEGAS,
  MAINE,
  PROVIDENCE,
  SALT_LAKE_CITY,
  SOUTH_DAKOTA,
  MISSOURI,
  WYOMING,
  OKLAHOMA,
  NORTH_DAKOTA,
  OREGON,
  PORTLAND,
  INDIANAPOLIS,
  ALBUQUERQUE,
  DES_MOINES,
  CHARLESTON_SC,
  NEW_ORLEANS,
  VIRGINIA_BEACH,
  BOISE,
  COLUMBUS,
  MEMPHIS,
  FORT_WORTH,
  OKLAHOMA_CITY,
  TUCSON,
  MESA,
  SIOUX_FALLS,
  FARGO,
  BURLINGTON,
  BILLINGS,
  PORTLAND_ME,
  JACKSON_MS,
  CHARLESTON_WV,
  CHEYENNE,
  ARKANSAS,
  ALASKA,
];
