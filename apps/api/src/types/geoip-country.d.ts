/** geoip-country kendi tiplerini getirmiyor; kullandığımız tek fonksiyon */
declare module "geoip-country" {
  const geoip: { lookup(ip: string): { country: string } | null };
  export default geoip;
}
