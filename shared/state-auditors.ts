// Each state's own auditor: the office's name and its home page. The auditor reports pipeline adds
// what each office's report list allows (pipeline/auditor-reports/offices.ts), and the Audits page
// links a state's auditor when it has no report list here.

export interface StateAuditor {
  fips: string;
  office: string;
  url: string;
}

export const STATE_AUDITORS: readonly StateAuditor[] = [
  {
    fips: "01",
    office: "Alabama Examiners of Public Accounts",
    url: "https://examiners.alabama.gov/",
  },
  {
    fips: "02",
    office: "Alaska Division of Legislative Audit",
    url: "https://legaudit.akleg.gov/",
  },
  { fips: "04", office: "Arizona Auditor General", url: "https://www.azauditor.gov/" },
  { fips: "05", office: "Arkansas Legislative Audit", url: "https://www.arklegaudit.gov/" },
  { fips: "06", office: "California State Auditor", url: "https://www.auditor.ca.gov/" },
  {
    fips: "08",
    office: "Colorado Office of the State Auditor",
    url: "https://leg.colorado.gov/agencies/office-state-auditor",
  },
  {
    fips: "09",
    office: "Connecticut Auditors of Public Accounts",
    url: "https://portal.ct.gov/apa",
  },
  { fips: "10", office: "Delaware Auditor of Accounts", url: "https://auditor.delaware.gov/" },
  {
    fips: "11",
    office: "Office of the District of Columbia Auditor",
    url: "https://dcauditor.org/",
  },
  { fips: "12", office: "Florida Auditor General", url: "https://flauditor.gov/" },
  {
    fips: "13",
    office: "Georgia Department of Audits and Accounts",
    url: "https://www.audits.ga.gov/",
  },
  { fips: "15", office: "Hawaii Office of the Auditor", url: "https://auditor.hawaii.gov/" },
  {
    fips: "16",
    office: "Idaho Legislative Services Office, Audits",
    url: "https://legislature.idaho.gov/lso/audit/",
  },
  { fips: "17", office: "Illinois Auditor General", url: "https://www.auditor.illinois.gov/" },
  { fips: "18", office: "Indiana State Board of Accounts", url: "https://www.in.gov/sboa/" },
  { fips: "19", office: "Iowa Auditor of State", url: "https://auditor.iowa.gov/" },
  {
    fips: "20",
    office: "Kansas Legislative Division of Post Audit",
    url: "https://www.kslpa.gov/",
  },
  { fips: "21", office: "Kentucky Auditor of Public Accounts", url: "https://www.auditor.ky.gov/" },
  { fips: "22", office: "Louisiana Legislative Auditor", url: "https://www.lla.la.gov/" },
  { fips: "23", office: "Maine Office of the State Auditor", url: "https://www.maine.gov/audit/" },
  {
    fips: "24",
    office: "Maryland Office of Legislative Audits",
    url: "https://www.ola.state.md.us/",
  },
  {
    fips: "25",
    office: "Massachusetts Office of the State Auditor",
    url: "https://www.mass.gov/orgs/office-of-the-state-auditor",
  },
  {
    fips: "26",
    office: "Michigan Office of the Auditor General",
    url: "https://audgen.michigan.gov/",
  },
  {
    fips: "27",
    office: "Minnesota Office of the Legislative Auditor",
    url: "https://www.auditor.leg.state.mn.us/",
  },
  { fips: "28", office: "Mississippi Office of the State Auditor", url: "https://www.osa.ms.gov/" },
  { fips: "29", office: "Missouri State Auditor", url: "https://auditor.mo.gov/" },
  { fips: "30", office: "Montana Legislative Audit Division", url: "https://legmt.gov/lad/" },
  {
    fips: "31",
    office: "Nebraska Auditor of Public Accounts",
    url: "https://auditors.nebraska.gov/",
  },
  { fips: "32", office: "Nevada Legislative Auditor", url: "https://www.leg.state.nv.us/audit/" },
  {
    fips: "33",
    office: "New Hampshire Legislative Budget Assistant, Audit Division",
    url: "https://gc.nh.gov/lba/audit/",
  },
  {
    fips: "34",
    office: "New Jersey Office of the State Auditor",
    url: "https://www.njleg.state.nj.us/legislative-agencies/office-of-the-state-auditor",
  },
  { fips: "35", office: "New Mexico Office of the State Auditor", url: "https://www.osa.nm.gov/" },
  {
    fips: "36",
    office: "New York Office of the State Comptroller",
    url: "https://www.osc.ny.gov/state-agencies/audits",
  },
  {
    fips: "37",
    office: "North Carolina Office of the State Auditor",
    url: "https://www.auditor.nc.gov/",
  },
  {
    fips: "38",
    office: "North Dakota Office of the State Auditor",
    url: "https://www.nd.gov/auditor/",
  },
  { fips: "39", office: "Ohio Auditor of State", url: "https://ohioauditor.gov/" },
  { fips: "40", office: "Oklahoma State Auditor and Inspector", url: "https://www.oksa.ok.gov/" },
  {
    fips: "41",
    office: "Oregon Secretary of State, Audits Division",
    url: "https://sos.oregon.gov/audits/Pages/default.aspx",
  },
  {
    fips: "42",
    office: "Pennsylvania Department of the Auditor General",
    url: "https://www.paauditor.gov/",
  },
  {
    fips: "44",
    office: "Rhode Island Office of the Auditor General",
    url: "https://www.oag.ri.gov/",
  },
  { fips: "45", office: "South Carolina Office of the State Auditor", url: "https://osa.sc.gov/" },
  {
    fips: "46",
    office: "South Dakota Department of Legislative Audit",
    url: "https://legislativeaudit.sd.gov/",
  },
  {
    fips: "47",
    office: "Tennessee Comptroller of the Treasury",
    url: "https://comptroller.tn.gov/",
  },
  { fips: "48", office: "Texas State Auditor's Office", url: "https://sao.texas.gov/" },
  { fips: "49", office: "Utah Office of the State Auditor", url: "https://auditor.utah.gov/" },
  { fips: "50", office: "Vermont State Auditor", url: "https://auditor.vermont.gov/" },
  {
    fips: "51",
    office: "Virginia Auditor of Public Accounts",
    url: "https://www.apa.virginia.gov/",
  },
  { fips: "53", office: "Washington State Auditor", url: "https://sao.wa.gov/" },
  {
    fips: "54",
    office: "West Virginia Legislative Auditor",
    url: "https://www.wvlegislature.gov/Joint/postaudit.cfm",
  },
  {
    fips: "55",
    office: "Wisconsin Legislative Audit Bureau",
    url: "https://legis.wisconsin.gov/lab/",
  },
  { fips: "56", office: "Wyoming Department of Audit", url: "https://audit.wyo.gov/" },
];
