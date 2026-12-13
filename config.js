// Connection to the shop's Supabase project.
// The publishable key is meant to be in the app: every record is protected by employee logins.
window.SHOP_CONFIG = {
  shopName: 'Vanderbeek Truck Accessories',
  supabaseUrl: 'https://spafeayjscsmfyqcctrh.supabase.co',
  supabaseKey: 'sb_publishable_pIBj6y3wzzD2lJ_8KnbXvA_pZh0xfUJ',
  // L&J Transport's van schedule (read-only: van number, out and back). L&J's own project and key.
  ljVans: {
    url: 'https://kghpyzmhvmenpoaqzwpr.supabase.co/functions/v1/van-schedule',
    key: 'sb_publishable_--wEhIt03VkKux5DJeqHAA_vKc9g9E6',
  },
};
