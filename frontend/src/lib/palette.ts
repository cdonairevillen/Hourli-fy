// Paleta para distinguir proyectos y labels (la API acepta cualquier #RRGGBB; esto solo facilita
// elegir). Son los 8 colores de la paleta de referencia de dataviz, en su orden: ese orden está
// validado para que colores vecinos se distingan también con daltonismo (scripts/validate_palette.js).
// La misma lista está en backend/app/services/catalog.py (color por defecto de las labels nuevas).
export const PALETTE = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948']
