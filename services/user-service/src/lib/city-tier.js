// City tier is used for health and motor pricing (docs/BUSINESS_RULES.md). Anything not listed is tier 3.
const TIER_1 = ['mumbai', 'delhi', 'new delhi', 'bengaluru', 'bangalore', 'chennai', 'kolkata', 'hyderabad', 'pune', 'ahmedabad'];
const TIER_2 = [
  'jaipur', 'lucknow', 'kanpur', 'nagpur', 'indore', 'bhopal', 'patna', 'vadodara', 'surat', 'coimbatore',
  'kochi', 'thiruvananthapuram', 'visakhapatnam', 'chandigarh', 'gurugram', 'gurgaon', 'noida', 'ghaziabad',
  'ludhiana', 'nashik', 'mysuru', 'mysore', 'bhubaneswar', 'dehradun', 'raipur', 'ranchi', 'guwahati', 'madurai',
  'vijayawada', 'agra', 'varanasi', 'amritsar', 'jodhpur', 'goa', 'mangaluru', 'mangalore',
];

export function cityTier(city) {
  if (!city) return null;
  const c = city.trim().toLowerCase();
  if (TIER_1.includes(c)) return 1;
  if (TIER_2.includes(c)) return 2;
  return 3;
}
