/** The longest address a job holds. */
export const MAX_JOB_ADDRESS = 500;

/** SQL for the address of a customer or a place as one line, or null without one. */
export const addressText = (table: string) =>
  `NULLIF(concat_ws(', ', ${table}.address_line1, ${table}.address_line2, ${table}.city,
    NULLIF(concat_ws(' ', ${table}.state, ${table}.postal_code), '')), '')`;

/** SQL for the address of a place. The main one's is on its customer. */
export const placeAddressText = (place: string, customer: string) =>
  `CASE WHEN ${place}.is_main THEN ${addressText(customer)} ELSE ${addressText(place)} END`;

/** SQL for what a place is called: its name, or else the start of its address. */
export const placeLabel = (place: string) =>
  `COALESCE(${place}.name, CASE WHEN ${place}.is_main THEN 'Main address' ELSE ${place}.address_line1 END)`;
