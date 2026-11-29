import { ConstructionActivityType, ConstructionElement, ElementCategory, QuantityCalculation } from '../types/project';

export interface CalculationInput {
  element: ConstructionElement;
  activity: ConstructionActivityType;
  customLength?: number;
  customWidth?: number;
  customHeight?: number;
  customThickness?: number;
  customArea?: number;
  customDeductions?: number;
}

export interface CalculationResult {
  activity: ConstructionActivityType;
  quantity: number;
  unit: 'm' | 'm²' | 'm³';
  formula: string;
  formulaDescription: string;
  breakdown: Record<string, number | string>;
}

export function calculateElementQuantity(input: CalculationInput): CalculationResult {
  const { element, activity } = input;

  const length = input.customLength !== undefined ? input.customLength : element.geometricLength || 0;
  const width = input.customWidth !== undefined ? input.customWidth : element.siteWidth || 0.23; // default 230mm wall / beam
  const height = input.customHeight !== undefined ? input.customHeight : element.siteHeight || 3.0; // default 3m floor height
  const thickness = input.customThickness !== undefined ? input.customThickness : element.siteThickness || 0.15; // default 150mm slab
  const area = input.customArea !== undefined ? input.customArea : element.geometricArea || (length * width);
  const deductions = input.customDeductions !== undefined ? input.customDeductions : element.openingDeductions || 0;
  const perimeter = element.perimeter || (2 * (length + width));

  switch (activity) {
    case 'Brickwork': {
      // Brick masonry volume: Gross Volume - Opening Deductions Volume
      // Length * Height * Thickness - (Deductions * Thickness)
      const grossArea = length * height;
      const netArea = Math.max(0, grossArea - deductions);
      const volume = Number((netArea * width).toFixed(3));
      return {
        activity,
        quantity: volume,
        unit: 'm³',
        formula: 'Net Area × Wall Thickness = (Length × Height − Deductions) × Width',
        formulaDescription: `(${length.toFixed(2)}m × ${height.toFixed(2)}m − ${deductions.toFixed(2)}m²) × ${width.toFixed(2)}m thk`,
        breakdown: {
          'Gross Area': `${grossArea.toFixed(2)} m²`,
          'Opening Deductions': `${deductions.toFixed(2)} m²`,
          'Net Area': `${netArea.toFixed(2)} m²`,
          'Wall Thickness': `${width.toFixed(2)} m`,
          'Net Volume': `${volume.toFixed(3)} m³`,
        },
      };
    }

    case 'Internal Plaster': {
      // Internal plaster surface area: (Length * Height) - Deductions
      const grossArea = length * height;
      const netArea = Math.max(0, Number((grossArea - deductions).toFixed(3)));
      return {
        activity,
        quantity: netArea,
        unit: 'm²',
        formula: 'Surface Area − Opening Deductions = (Length × Height) − Deductions',
        formulaDescription: `(${length.toFixed(2)}m × ${height.toFixed(2)}m) − ${deductions.toFixed(2)}m²`,
        breakdown: {
          'Gross Wall Face': `${grossArea.toFixed(2)} m²`,
          'Opening Deductions': `${deductions.toFixed(2)} m²`,
          'Net Plaster Area': `${netArea.toFixed(3)} m²`,
        },
      };
    }

    case 'Internal Wall Plaster':
    case 'Wall Care Putty':
    case 'Ceiling Plaster':
    case 'Waterproofing':
    case 'Sunken Filling':
    case 'Screed':
    case 'Plumbing':
    case 'Floor Tile':
    case 'Corridor Granite':
    case 'Toilet Flooring':
    case 'Dado': {
      const measuredArea = area > 0 ? area : length * height;
      const quantity = Number(measuredArea.toFixed(3));
      return {
        activity,
        quantity,
        unit: 'm²',
        formula: 'Measured Surface Area',
        formulaDescription: `${quantity.toFixed(3)} m² from CAD takeoff`,
        breakdown: { 'Measured Area': `${quantity.toFixed(3)} m²` },
      };
    }

    case 'Skirting': {
      const skirtingArea = Number((perimeter * height).toFixed(3));
      return {
        activity,
        quantity: skirtingArea,
        unit: 'm²',
        formula: 'Room Perimeter × Skirting Height',
        formulaDescription: `${perimeter.toFixed(3)} m × ${height.toFixed(3)} m`,
        breakdown: { 'Skirting Surface Area': `${skirtingArea.toFixed(3)} m²` },
      };
    }

    case 'External Plaster': {
      // External plaster surface area
      const grossArea = length * height;
      const netArea = Math.max(0, Number((grossArea - deductions).toFixed(3)));
      return {
        activity,
        quantity: netArea,
        unit: 'm²',
        formula: 'External Surface Area − Opening Deductions = (Length × Height) − Deductions',
        formulaDescription: `(${length.toFixed(2)}m × ${height.toFixed(2)}m) − ${deductions.toFixed(2)}m²`,
        breakdown: {
          'Gross Elevation Face': `${grossArea.toFixed(2)} m²`,
          'Window/Louver Deductions': `${deductions.toFixed(2)} m²`,
          'Net External Plaster': `${netArea.toFixed(3)} m²`,
        },
      };
    }

    case 'Concrete': {
      // Structural concrete: Length * Width * Height
      // For column: cross-sectional area * height or (colLength * colWidth * height)
      let vol = 0;
      let formula = 'Length × Width × Height';
      let desc = '';

      if (element.category === 'Column') {
        if (area > 0) {
          vol = Number((area * height).toFixed(3));
          formula = 'Column Footprint Area × Clear Height';
          desc = `${area.toFixed(2)}m² × ${height.toFixed(2)}m`;
        } else {
          const colLength = length > 0 ? length : 0.45;
          const colWidth = width > 0 ? width : 0.45;
          vol = Number((colLength * colWidth * height).toFixed(3));
          formula = 'Column Width × Column Depth × Clear Height';
          desc = `${colLength.toFixed(2)}m × ${colWidth.toFixed(2)}m × ${height.toFixed(2)}m`;
        }
      } else if (element.category === 'Beam') {
        vol = Number((length * width * height).toFixed(3)); // height here represents beam depth
        formula = 'Beam Length × Beam Width × Beam Depth';
        desc = `${length.toFixed(2)}m span × ${width.toFixed(2)}m width × ${height.toFixed(2)}m depth`;
      } else if (area > 0) {
        vol = Number((area * height).toFixed(3));
        formula = 'Measured Plan Area × Concrete Depth';
        desc = `${area.toFixed(2)}m² × ${height.toFixed(2)}m depth`;
      } else {
        vol = Number((length * width * height).toFixed(3));
        desc = `${length.toFixed(2)}m × ${width.toFixed(2)}m × ${height.toFixed(2)}m`;
      }

      return {
        activity,
        quantity: vol,
        unit: 'm³',
        formula,
        formulaDescription: desc,
        breakdown: {
          'Length / Span': `${length.toFixed(2)} m`,
          'Width / Breadth': `${width.toFixed(2)} m`,
          'Height / Depth': `${height.toFixed(2)} m`,
          'Concrete Volume': `${vol.toFixed(3)} m³`,
        },
      };
    }

    case 'Slab Concrete': {
      // Slab Concrete = Slab Area * Thickness
      const effectiveArea = area > 0 ? area : length * width;
      const vol = Number((effectiveArea * thickness).toFixed(3));
      return {
        activity,
        quantity: vol,
        unit: 'm³',
        formula: 'Slab Area × Slab Thickness',
        formulaDescription: `${effectiveArea.toFixed(2)} m² × ${thickness.toFixed(2)} m thickness`,
        breakdown: {
          'Slab Panel Area': `${effectiveArea.toFixed(2)} m²`,
          'Slab Thickness': `${thickness.toFixed(2)} m`,
          'Slab Concrete Volume': `${vol.toFixed(3)} m³`,
        },
      };
    }

    case 'Shuttering': {
      // Formwork contact area based on element category
      let shutteringArea = 0;
      let formula = '';
      let desc = '';
      const breakdown: Record<string, string> = {};

      if (element.category === 'Column') {
        // Column formwork = Perimeter * Clear Height
        const colPerimeter = perimeter > 0 && perimeter < 10 ? perimeter : 2 * (length + width);
        shutteringArea = Number((colPerimeter * height).toFixed(3));
        formula = 'Perimeter × Column Clear Height = 2 × (Length + Width) × Height';
        desc = `2 × (${length.toFixed(2)}m + ${width.toFixed(2)}m) × ${height.toFixed(2)}m`;
        breakdown['Perimeter'] = `${colPerimeter.toFixed(2)} m`;
        breakdown['Clear Height'] = `${height.toFixed(2)} m`;
      } else if (element.category === 'Beam') {
        // Beam formwork = Bottom soffit (Width * Length) + 2 Sides (2 * Depth * Length)
        const bottomArea = width * length;
        const sideArea = 2 * (height * length);
        shutteringArea = Number((bottomArea + sideArea).toFixed(3));
        formula = 'Beam Soffit + 2 Sides = (Width × Span) + 2 × (Depth × Span)';
        desc = `(${width.toFixed(2)}m × ${length.toFixed(2)}m) + 2 × (${height.toFixed(2)}m × ${length.toFixed(2)}m)`;
        breakdown['Bottom Soffit Area'] = `${bottomArea.toFixed(2)} m²`;
        breakdown['2 × Side Formwork'] = `${sideArea.toFixed(2)} m²`;
      } else if (element.category === 'Slab') {
        // Slab formwork = Soffit area + perimeter edge formwork
        const edgeArea = perimeter * thickness;
        const effectiveArea = area > 0 ? area : length * width;
        shutteringArea = Number((effectiveArea + edgeArea).toFixed(3));
        formula = 'Slab Soffit Area + Edge Formwork (Perimeter × Thickness)';
        desc = `${effectiveArea.toFixed(2)} m² + (${perimeter.toFixed(2)}m × ${thickness.toFixed(2)}m)`;
        breakdown['Slab Soffit Contact'] = `${effectiveArea.toFixed(2)} m²`;
        breakdown['Edge Stop Formwork'] = `${edgeArea.toFixed(2)} m²`;
      } else if (element.category === 'Wall') {
        // Wall shuttering = 2 faces - deductions
        const twoFaces = 2 * (length * height);
        shutteringArea = Math.max(0, Number((twoFaces - 2 * deductions).toFixed(3)));
        formula = '2 Faces × (Length × Height) − 2 × Opening Deductions';
        desc = `2 × (${length.toFixed(2)}m × ${height.toFixed(2)}m) − 2 × (${deductions.toFixed(2)}m²)`;
        breakdown['Total 2-Face Area'] = `${twoFaces.toFixed(2)} m²`;
        breakdown['Opening Deductions (2 sides)'] = `${(2 * deductions).toFixed(2)} m²`;
      } else if (perimeter > 0) {
        shutteringArea = Number((perimeter * height).toFixed(3));
        formula = 'Element Perimeter × Concrete Depth';
        desc = `${perimeter.toFixed(2)}m perimeter × ${height.toFixed(2)}m depth`;
        breakdown['Element Perimeter'] = `${perimeter.toFixed(2)} m`;
        breakdown['Concrete Depth'] = `${height.toFixed(2)} m`;
      } else {
        shutteringArea = Number((length * height).toFixed(3));
        formula = 'Length × Height';
        desc = `${length.toFixed(2)}m × ${height.toFixed(2)}m`;
      }

      return {
        activity,
        quantity: shutteringArea,
        unit: 'm²',
        formula,
        formulaDescription: desc,
        breakdown: {
          ...breakdown,
          'Total Shuttering Area': `${shutteringArea.toFixed(3)} m²`,
        },
      };
    }

    case 'Flooring': {
      // Flooring area = Area of room / slab panel
      const floorArea = area > 0 ? area : length * width;
      const netFlooring = Math.max(0, Number(floorArea.toFixed(3)));
      return {
        activity,
        quantity: netFlooring,
        unit: 'm²',
        formula: 'Floor Plan Area',
        formulaDescription: area > 0 ? `${area.toFixed(2)} m² (from CAD enclosed boundary)` : `${length.toFixed(2)}m × ${width.toFixed(2)}m`,
        breakdown: {
          'Enclosed Floor Area': `${netFlooring.toFixed(3)} m²`,
        },
      };
    }

    case 'Painting': {
      // Painting surface area = Net Plaster / Surface area
      const grossArea = length * height;
      const netArea = Math.max(0, Number((grossArea - deductions).toFixed(3)));
      return {
        activity,
        quantity: netArea,
        unit: 'm²',
        formula: 'Wall Painting Area = (Length × Height) − Opening Deductions',
        formulaDescription: `(${length.toFixed(2)}m × ${height.toFixed(2)}m) − ${deductions.toFixed(2)}m²`,
        breakdown: {
          'Gross Surface': `${grossArea.toFixed(2)} m²`,
          'Opening Deductions': `${deductions.toFixed(2)} m²`,
          'Net Painting Surface': `${netArea.toFixed(3)} m²`,
        },
      };
    }

    case 'Door and Window Fixing': {
      return {
        activity,
        quantity: Number(length.toFixed(3)),
        unit: 'm',
        formula: 'Measured Opening Length',
        formulaDescription: `${length.toFixed(3)} m`,
        breakdown: { 'Measured Length': `${length.toFixed(3)} m` },
      };
    }

    default:
      return {
        activity,
        quantity: 0,
        unit: 'm',
        formula: 'Linear Measurement',
        formulaDescription: `${length.toFixed(2)} m`,
        breakdown: { Length: `${length.toFixed(2)} m` },
      };
  }
}

/**
 * Returns available construction activities for an element category
 */
export function getRecommendedActivities(category: ElementCategory): ConstructionActivityType[] {
  switch (category) {
    case 'Wall':
      return ['Brickwork', 'Internal Wall Plaster', 'Wall Care Putty', 'Painting', 'External Plaster', 'Shuttering'];
    case 'Column':
      return ['Concrete', 'Shuttering', 'Internal Plaster', 'Painting'];
    case 'Beam':
      return ['Concrete', 'Shuttering', 'Internal Plaster', 'Painting'];
    case 'Slab':
      return ['Slab Concrete', 'Floor Tile', 'Corridor Granite', 'Ceiling Plaster', 'Shuttering'];
    case 'Door':
    case 'Window':
    case 'Opening':
      return [];
    default:
      return ['Concrete', 'Brickwork', 'Internal Plaster', 'External Plaster', 'Shuttering', 'Flooring', 'Painting'];
  }
}
