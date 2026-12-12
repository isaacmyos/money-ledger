# Licenses for per-place checkbook data

Most checkbook data comes from US state and city governments as public records. A few publishers attach their own license. Those files carry that license, and the attribution below:

| File      | Source                                                                  | License                                                                            | Attribution                                                                                                                                                      |
| --------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `40.json` | Oklahoma, data.ok.gov "State of Oklahoma Vendor Payments" FY2017-FY2021 | Creative Commons Attribution                                                       | Contains information from the State of Oklahoma's open data portal (data.ok.gov), Office of Management and Enterprise Services.                                  |
| `50.json` | Vermont, data.vermont.gov dataset `786x-sbp3`                           | [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | Contains information from the State of Vermont's open data portal, made available under the ODbL. Our derived database `50.json` is also offered under the ODbL. |

When you add a place whose data has a license, add a row here, and put the license in that place's `data/sources/checkbooks-<code>.json` `terms`.
