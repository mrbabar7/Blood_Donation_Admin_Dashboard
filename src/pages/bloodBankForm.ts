// Names of what a blood bank states on the new registration form. The keys come from the
// server (services/bloodBank/registration.js).
export const COMPONENT_LABEL: Record<string, string> = { whole_blood: "Whole blood", red_cells: "Red cells", platelets: "Platelets", plasma: "Plasma", cryo: "Cryoprecipitate" };
export const FACILITY_LABEL: Record<string, string> = {
  donation_on_site: "Accepts donors on site", platelet_donation: "Accepts platelet donors", waiting_area: "Waiting area",
  women_area: "Separate area for women", wheelchair_access: "Wheelchair access", parking: "Parking",
};
export const LICENCE_KIND_LABEL: Record<string, string> = { regular: "Regular", provisional: "Provisional" };

export type Services = { components?: string[]; facilities?: string[]; hospitalBased?: boolean | null; parentHospital?: string; email?: string; website?: string; secondPhone?: string };
export type Doctor = { fullName?: string; pmdcNumber?: string };

const names = (keys: string[] | undefined, labels: Record<string, string>) => (keys || []).map((k) => labels[k] || k).join(", ");
export const serviceRows = (s: Services): [string, string][] => [
  ["Blood components", names(s.components, COMPONENT_LABEL)],
  ["Facilities", names(s.facilities, FACILITY_LABEL)],
  ["Part of a hospital", s.hospitalBased === true ? s.parentHospital || "Yes" : s.hospitalBased === false ? "No" : ""],
  ["Email", s.email || ""], ["Website", s.website || ""], ["Second phone", s.secondPhone || ""],
];
export const doctorText = (d?: Doctor) => (d?.fullName ? `${d.fullName}${d.pmdcNumber ? `, PMDC ${d.pmdcNumber}` : ""}` : "");
