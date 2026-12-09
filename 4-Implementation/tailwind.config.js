/* Tailwind build settings. The compiled result is static/css/tailwind.css (see README: "Rebuild the CSS"). */
module.exports = {
  content: [
    "./templates/**/*.html",
    "./static/js/**/*.js",
    "./accounts/*.py",              // form input classes live in Python
    "./core/templatetags/*.py",     // risk colour classes live in Python
  ],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#050b14", 900: "#0a1422", 800: "#101c2e" },
        mint: { 300: "#86efac", 400: "#4ade80", 500: "#22c55e" },
      },
      fontFamily: { sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
