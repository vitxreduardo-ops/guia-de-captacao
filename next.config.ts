import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    // Página estática do orçamento do podcast da Standbyte (public/orcamento-podcast-standbyte.html).
    return [{ source: "/orcamento-podcast-standbyte", destination: "/orcamento-podcast-standbyte.html" },
      { source: "/orcamento-podcast-standbyte-3-pessoas", destination: "/orcamento-podcast-standbyte-3-pessoas.html" },
    ];
  },
};

export default nextConfig;
