/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Fotos de catálogo de Merch (bucket público "merch-fotos") — ahora
    // que son URLs estables (ya no base64 embebido), next/image puede
    // redimensionarlas/comprimirlas y el navegador cachearlas entre
    // visitas (2-dic, José: "mayor fluidez").
    remotePatterns: [
      {
        protocol: "https",
        hostname: "qnpilctnglvhwnbayelq.supabase.co",
        pathname: "/storage/v1/object/public/merch-fotos/**",
      },
    ],
  },
};
export default nextConfig;
