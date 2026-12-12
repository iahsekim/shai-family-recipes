/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#FBF7F1',
        paper: '#FFFFFF',
        ink: '#2A2420',
        muted: '#7A6F66',
        line: '#ECE4DA',
        clay: { DEFAULT: '#C2552F', dark: '#A3441F', light: '#F6E3DA' },
        olive: { DEFAULT: '#6B7A3A', light: '#E9EDDA' },
        liked: '#4F8A4B', meh: '#D9A23B', disliked: '#C2452F', absent: '#D6CEC5',
      },
      fontFamily: {
        serif: ['Fraunces', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: { xl2: '1.25rem' },
    },
  },
  plugins: [],
};
