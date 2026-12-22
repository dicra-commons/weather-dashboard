// Loaded after the Tailwind CDN script. Kept out of index.html because the CDN's CSP blocks inline scripts.
  tailwind.config = {
    theme: {
      extend: {
        fontFamily: {
          // --script-font: the Noto font of the chosen language (i18n/index.tsx), for the letters Inter does not have
          sans: ['Inter', 'var(--script-font, sans-serif)', 'sans-serif'],
        },
        colors: {
          terracotta: '#C47053',
          olive: '#6B705C',
          goldenrod: '#DDA15E',
          dustblue: '#708A92',
          slate: '#8A8173',
          electro: '#BC4749',
          softclay: '#F3EBE3',
          bonewhite: '#EDEDE9',
          charcoal: '#2A2A2A',
          ashgray: '#DAD7CD',
          success: '#606C38',
          caution: '#DDA15E',
          info: '#708A92',
          danger: '#9B2226'
        },
        backgroundImage: {
          'noise': "url('data:image/svg+xml,%3Csvg viewBox=%220 0 200 200%22 xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cfilter id=%22noiseFilter%22%3E%3CfeTurbulence type=%22fractalNoise%22 baseFrequency=%220.65%22 numOctaves=%223%22 stitchTiles=%22stitch%22/%3E%3C/filter%3E%3Crect width=%22100%25%22 height=%22100%25%22 filter=%22url(%23noiseFilter)%22 opacity=%220.05%22/%3E%3C/svg%3E')",
        }
      }
    }
  };
