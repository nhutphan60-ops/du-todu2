import React, { useState, useEffect } from 'react';
import { 
  CalculationInputs, 
  CalculationResult, 
  FoundationType, 
  RoofType,
  BasementType,
  AreaBreakdownItem,
  DesignCostItem
} from './types';
import {
  FOUNDATION_COEFFICIENTS,
  ROOF_COEFFICIENTS,
  BASEMENT_COEFFICIENTS,
  TERRACE_COEFFICIENT,
  FLOOR_COEFFICIENT,
  MEZZANINE_VOID_COEFFICIENT,
  YARD_COEFFICIENT,
  FOUNDATION_LABELS,
  ROOF_LABELS,
  BASEMENT_LABELS,
} from './constants';
import InfoTooltip from './components/InfoTooltip';
import ConstructionChart from './components/ConstructionChart';
import { analyzeConstructionCost } from './services/geminiService';
import { DollarSign, Home, Layout, PenTool, Sparkles, Loader2, Coins, Trees, Ruler, FileText } from 'lucide-react';

// Format currency helper
const formatCurrency = (val: number) => 
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val);

const App: React.FC = () => {
  // --- State ---
  const [inputs, setInputs] = useState<CalculationInputs>({
    width: 5,
    length: 12,
    floors: 2,
    hasBasement: false,
    basementType: BasementType.DEPTH_LT_13,
    hasTerrace: false,
    // Mezzanine
    hasMezzanine: false,
    mezzaninePercent: 50, // Default 50%

    // Yards
    frontYardArea: 0,
    backYardArea: 0,
    
    foundationType: FoundationType.SINGLE,
    roofType: RoofType.CONCRETE,
    
    // Custom Pricing Defaults
    roughPrice: 3700000,
    finishingBasicPrice: 2300000,
    finishingPremiumPrice: 3200000,
    usePremiumFinishing: false,

    // Design Pricing Defaults
    architecturePrice: 180000,
    structuralPrice: 60000,
    mepPrice: 60000,
    interiorPrice: 200000,
  });

  const [result, setResult] = useState<CalculationResult | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiAdvice, setAiAdvice] = useState<string | null>(null);

  // --- Calculation Logic ---
  useEffect(() => {
    const calculate = () => {
      const { 
        width, length, floors, 
        hasBasement, basementType,
        hasTerrace, 
        hasMezzanine, mezzaninePercent,
        frontYardArea, backYardArea,
        foundationType, roofType, 
        roughPrice, finishingBasicPrice, finishingPremiumPrice, usePremiumFinishing,
        architecturePrice, structuralPrice, mepPrice, interiorPrice
      } = inputs;
      
      // Calculate Unit Price first
      const selectedFinishingPrice = usePremiumFinishing ? finishingPremiumPrice : finishingBasicPrice;
      const unitPrice = roughPrice + selectedFinishingPrice;

      const baseArea = width * length; // Diện tích xây dựng cơ sở (Length x Width)
      
      const breakdownItems: Omit<AreaBreakdownItem, 'cost'>[] = [];

      // --- 1. CONSTRUCTION AREA CALCULATION ---

      // 1. Móng
      const foundationCoeff = FOUNDATION_COEFFICIENTS[foundationType];
      const foundationArea = baseArea * foundationCoeff;
      breakdownItems.push({
        name: 'Móng',
        originalArea: baseArea,
        coefficient: foundationCoeff,
        convertedArea: foundationArea,
        note: FOUNDATION_LABELS[foundationType]
      });

      // 2. Hầm (Nếu có)
      if (hasBasement) {
        const basementCoeff = BASEMENT_COEFFICIENTS[basementType];
        const basementConvertedArea = baseArea * basementCoeff;
        breakdownItems.push({
          name: 'Tầng Hầm',
          originalArea: baseArea,
          coefficient: basementCoeff,
          convertedArea: basementConvertedArea,
          note: BASEMENT_LABELS[basementType]
        });
      }

      // 3. Các tầng (Tách Trệt và Lầu)
      // Tầng Trệt
      const groundFloorArea = baseArea * FLOOR_COEFFICIENT;
      breakdownItems.push({
        name: 'Tầng Trệt',
        originalArea: baseArea,
        coefficient: FLOOR_COEFFICIENT,
        convertedArea: groundFloorArea,
        note: '100% diện tích sàn'
      });

      // Các tầng lầu (nếu floors > 1)
      let upperFloorsArea = 0;
      if (floors > 1) {
        const upperFloorsCount = floors - 1;
        upperFloorsArea = baseArea * upperFloorsCount * FLOOR_COEFFICIENT;
        breakdownItems.push({
          name: `Các tầng lầu (${upperFloorsCount} tầng)`,
          originalArea: baseArea * upperFloorsCount,
          coefficient: FLOOR_COEFFICIENT,
          convertedArea: upperFloorsArea,
          note: '100% diện tích sàn'
        });
      }

      // 4. Tầng lửng (Nếu có)
      let mezzanineFloorConvertedArea = 0;
      if (hasMezzanine) {
        // Diện tích sàn lửng
        const mezzanineFloorArea = baseArea * (mezzaninePercent / 100);
        // Diện tích thông tầng (Void)
        const mezzanineVoidArea = baseArea - mezzanineFloorArea;
        
        mezzanineFloorConvertedArea = mezzanineFloorArea * 1.0;

        // Add Floor part
        breakdownItems.push({
          name: 'Sàn Tầng Lửng',
          originalArea: mezzanineFloorArea,
          coefficient: 1.0, // 100%
          convertedArea: mezzanineFloorConvertedArea,
          note: `${mezzaninePercent}% diện tích xây dựng`
        });

        // Add Void part
        breakdownItems.push({
          name: 'Thông Tầng Lửng',
          originalArea: mezzanineVoidArea,
          coefficient: MEZZANINE_VOID_COEFFICIENT,
          convertedArea: mezzanineVoidArea * MEZZANINE_VOID_COEFFICIENT,
          note: '55% diện tích thông tầng'
        });
      }

      // 5. Sân thượng (Nếu có)
      let terraceConvertedArea = 0;
      if (hasTerrace) {
        terraceConvertedArea = baseArea * TERRACE_COEFFICIENT;
        breakdownItems.push({
          name: 'Sân Thượng',
          originalArea: baseArea,
          coefficient: TERRACE_COEFFICIENT,
          convertedArea: terraceConvertedArea,
          note: '50% diện tích'
        });
      }

      // 6. Mái
      const roofCoeff = ROOF_COEFFICIENTS[roofType];
      const roofArea = baseArea * roofCoeff;
      breakdownItems.push({
        name: 'Mái',
        originalArea: baseArea,
        coefficient: roofCoeff,
        convertedArea: roofArea,
        note: ROOF_LABELS[roofType]
      });

      // 7. Sân Trước & Sân Sau
      if (frontYardArea > 0) {
        breakdownItems.push({
          name: 'Sân Trước',
          originalArea: frontYardArea,
          coefficient: YARD_COEFFICIENT,
          convertedArea: frontYardArea * YARD_COEFFICIENT,
          note: '50% diện tích sân'
        });
      }

      if (backYardArea > 0) {
        breakdownItems.push({
          name: 'Sân Sau',
          originalArea: backYardArea,
          coefficient: YARD_COEFFICIENT,
          convertedArea: backYardArea * YARD_COEFFICIENT,
          note: '50% diện tích sân'
        });
      }

      // Calculate final costs for each construction item
      const breakdown: AreaBreakdownItem[] = breakdownItems.map(item => ({
        ...item,
        cost: item.convertedArea * unitPrice
      }));

      // Tổng diện tích xây dựng quy đổi (bao gồm tất cả hạng mục)
      const totalConvertedArea = breakdown.reduce((acc, item) => acc + item.convertedArea, 0);
      const constructionCost = totalConvertedArea * unitPrice;


      // --- 2. DESIGN COST CALCULATION ---
      
      // Kiến trúc & Nội thất: Sàn từ trệt trở lên (Trệt + Lầu + Lửng + Sân Thượng)
      // Vẫn giữ nguyên logic cũ: chỉ tính phần sàn sử dụng, không tính hầm/móng/mái/thông tầng
      const designAreaArchitectureInterior = groundFloorArea + upperFloorsArea + mezzanineFloorConvertedArea + terraceConvertedArea;

      // Kết cấu & MEP: Lấy theo TỔNG diện tích xây dựng quy đổi
      // Bao gồm: Móng, Hầm, Sàn tầng, Sân thượng, Mái, Sân, Ô thông tầng lửng...
      const designAreaStructureMEP = totalConvertedArea;

      const designBreakdown: DesignCostItem[] = [
        {
          name: 'Thiết Kế Kiến Trúc',
          area: designAreaArchitectureInterior,
          price: architecturePrice,
          cost: designAreaArchitectureInterior * architecturePrice,
          note: 'Sàn trệt trở lên'
        },
        {
          name: 'Thiết Kế Nội Thất',
          area: designAreaArchitectureInterior,
          price: interiorPrice,
          cost: designAreaArchitectureInterior * interiorPrice,
          note: 'Sàn trệt trở lên'
        },
        {
          name: 'Thiết Kế Kết Cấu',
          area: designAreaStructureMEP,
          price: structuralPrice,
          cost: designAreaStructureMEP * structuralPrice,
          note: 'Tổng diện tích xây dựng (gồm móng, hầm, mái...)'
        },
        {
          name: 'Thiết Kế MEP',
          area: designAreaStructureMEP,
          price: mepPrice,
          cost: designAreaStructureMEP * mepPrice,
          note: 'Tổng diện tích xây dựng (gồm móng, hầm, mái...)'
        }
      ];

      const totalDesignCost = designBreakdown.reduce((acc, item) => acc + item.cost, 0);

      setResult({
        breakdown,
        totalConvertedArea,
        unitPrice,
        constructionCost,
        designBreakdown,
        totalDesignCost,
        totalProjectCost: constructionCost + totalDesignCost
      });
      
      setAiAdvice(null);
    };

    calculate();
  }, [inputs]);

  // --- Handlers ---
  const handleInputChange = (field: keyof CalculationInputs, value: any) => {
    setInputs(prev => ({ ...prev, [field]: value }));
  };

  const handleConsultAI = async () => {
    if (!result) return;
    setIsAiLoading(true);
    const advice = await analyzeConstructionCost(inputs, result);
    setAiAdvice(advice);
    setIsAiLoading(false);
  };

  return (
    <div className="min-h-screen pb-12 font-sans text-gray-800">
      {/* Header */}
      <header className="bg-blue-900 text-white py-6 shadow-lg">
        <div className="container mx-auto px-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="bg-white p-1 rounded-lg shrink-0 overflow-hidden">
               <img src="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gIoSUNDX1BST0ZJTEUAAQEAAAIYanhsIARAAABtbnRyUkdCIFhZWiAH4wAMAAEAAAAAAABhY3NwQVBQTAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLWp4bCACufkBQHM6b/D/A/Tw9worAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAtkZXNjAAABCAAAAERjcHJ0AAABTAAAACR3dHB0AAABcAAAABRjaGFkAAABhAAAACxjaWNwAAABsAAAAAxyWFlaAAABvAAAABRnWFlaAAAB0AAAABRiWFlaAAAB5AAAABRyVFJDAAAB+AAAACBnVFJDAAAB+AAAACBiVFJDAAAB+AAAACBtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACYAAAAcAFIARwBCAF8ARAA2ADUAXwBTAFIARwBfAFIAZQBsAF8AUwBSAEcAAG1sdWMAAAAAAAAAAQAAAAxlblVTAAAABgAAABwAQwBDADAAAFhZWiAAAAAAAAD21gABAAAAANMtc2YzMgAAAAAAAQxAAAAF3f//8yoAAAeSAAD9kP//+6P///2jAAAD2wAAwIFjaWNwAAAAAAENAAFYWVogAAAAAAAAb58AADj1AAADkFhZWiAAAAAAAABilgAAt4cAABjbWFlaIAAAAAAAACSiAAAPhQAAttZwYXJhAAAAAAADAAAAAmZmAADypwAADVkAABPQAAAKW//bAEMAAgEBAQEBAgEBAQICAgICBAMCAgICBQQEAwQGBQYGBgUGBgYHCQgGBwkHBgYICwgJCgoKCgoGCAsMCwoMCQoKCv/bAEMBAgICAgICBQMDBQoHBgcKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCv/AABEIAhQCFQMBEQACEQEDEQH/xAAeAAEAAgMBAQEBAQAAAAAAAAAACQoGBwgDBQQBAv/EAHMQAAECBAIEBAkQERAHBgcBAAADBAIFBgcBCAkKEhMRFCI5FSEjMjhydXe0FhokMTM0NkJSYnN2grO1thcYN0FDUVNYcXSBg5OissPUGSVEVFZZYWOEkpSVlpeh0jU6ZJGkwtVFZaPR0/AmJ1VXhbHi4//EABwBAQACAwEBAQAAAAAAAAAAAAADBwQFBggCAf/EAEIRAQABAgMDBwgIBQIHAAAAAAABBQYCAwQHETUSITEzNDZxExQVMkFDgbEWIkRRYZHB8CMkN6HhQtIlJnJzgsLR/9oADAMBAAIRAxEAPwCfwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//2Q==" alt="Logo Homeholic" className="h-16 w-auto object-contain" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold">Bảng Khái Toán CÔNG TY HOMEHOLIC - KS Phan Minh Nhựt</h1>
              <p className="text-blue-200 text-xs md:text-sm opacity-90">Công cụ tính toán chi phí chính xác đến 95%</p>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* INPUT SECTION */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-xl shadow-md p-6 border border-gray-100">
            <div className="flex items-center gap-2 mb-6 border-b pb-4">
              <PenTool className="text-blue-600" size={20} />
              <h2 className="text-lg font-semibold text-gray-800">Thông Số Công Trình</h2>
            </div>

            {/* Dimensions */}
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-2">Chiều Rộng (m)</label>
                <input 
                  type="number" 
                  min="1"
                  value={inputs.width}
                  onChange={(e) => handleInputChange('width', Number(e.target.value))}
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-2">Chiều Dài (m)</label>
                <input 
                  type="number" 
                  min="1"
                  value={inputs.length}
                  onChange={(e) => handleInputChange('length', Number(e.target.value))}
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                />
              </div>
            </div>
            
            <div className="mb-6 p-3 bg-gray-50 rounded-lg text-sm text-center text-gray-600 border border-gray-100">
              Diện tích xây dựng sàn: <span className="font-bold text-blue-600">{inputs.width * inputs.length} m²</span>
            </div>

            {/* Structure Config */}
            <div className="space-y-4 mb-6">
              <div>
                <label className="flex items-center text-sm font-medium text-gray-600 mb-2">
                  Số Tầng (bao gồm trệt)
                  <InfoTooltip text="Trệt + Các lầu" />
                </label>
                <div className="flex items-center gap-4">
                   <input 
                    type="range" 
                    min="1" 
                    max="11" 
                    value={inputs.floors}
                    onChange={(e) => handleInputChange('floors', Number(e.target.value))}
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <span className="font-bold text-blue-600 min-w-[3rem] text-center bg-blue-50 px-2 py-1 rounded">{inputs.floors} Tầng</span>
                </div>
              </div>

              {/* Mezzanine Section */}
              <div className="border border-blue-100 rounded-lg p-3 bg-blue-50/50">
                <label className="flex items-center cursor-pointer mb-3">
                  <input 
                    type="checkbox"
                    checked={inputs.hasMezzanine}
                    onChange={(e) => handleInputChange('hasMezzanine', e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 font-medium text-gray-700">Có Tầng Lửng</span>
                </label>

                {inputs.hasMezzanine && (
                  <div className="pl-6">
                    <div className="flex justify-between text-xs text-gray-600 mb-1">
                      <span>Diện tích sàn lửng: {inputs.mezzaninePercent}%</span>
                      <span>Thông tầng: {100 - inputs.mezzaninePercent}%</span>
                    </div>
                    <input 
                      type="range" 
                      min="10" 
                      max="90" 
                      step="5"
                      value={inputs.mezzaninePercent}
                      onChange={(e) => handleInputChange('mezzaninePercent', Number(e.target.value))}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                    <div className="text-xs text-gray-500 mt-1 italic">
                      * Sàn tính 100%, Thông tầng tính 55%
                    </div>
                  </div>
                )}
              </div>

              {/* Yard Section */}
              <div className="border border-green-100 rounded-lg p-3 bg-green-50/50">
                 <div className="flex items-center gap-2 mb-2">
                   <Trees size={16} className="text-green-600"/>
                   <span className="font-medium text-gray-700 text-sm">Diện tích Sân (m²)</span>
                 </div>
                 <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-gray-600 mb-1">Sân Trước</label>
                      <input 
                        type="number" 
                        min="0"
                        value={inputs.frontYardArea}
                        onChange={(e) => handleInputChange('frontYardArea', Number(e.target.value))}
                        className="w-full px-3 py-1.5 border rounded focus:ring-2 focus:ring-green-500 text-sm"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-600 mb-1">Sân Sau</label>
                      <input 
                        type="number" 
                        min="0"
                        value={inputs.backYardArea}
                        onChange={(e) => handleInputChange('backYardArea', Number(e.target.value))}
                        className="w-full px-3 py-1.5 border rounded focus:ring-2 focus:ring-green-500 text-sm"
                        placeholder="0"
                      />
                    </div>
                 </div>
              </div>

              {/* Basement Config */}
              <div className="border border-purple-100 rounded-lg p-3 bg-purple-50/50">
                <label className="flex items-center cursor-pointer mb-2">
                  <input 
                    type="checkbox"
                    checked={inputs.hasBasement}
                    onChange={(e) => handleInputChange('hasBasement', e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 text-sm font-medium text-gray-700">Có Tầng Hầm</span>
                </label>
                
                {inputs.hasBasement && (
                  <div className="pl-6 mt-2">
                    <label className="block text-xs text-gray-600 mb-1">Độ sâu hầm</label>
                    <select 
                      value={inputs.basementType}
                      onChange={(e) => handleInputChange('basementType', e.target.value)}
                      className="w-full px-3 py-1.5 border rounded-lg bg-white focus:ring-2 focus:ring-purple-500 text-sm"
                    >
                      {Object.entries(BASEMENT_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4">
                <label className="flex items-center p-3 border rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                  <input 
                    type="checkbox"
                    checked={inputs.hasTerrace}
                    onChange={(e) => handleInputChange('hasTerrace', e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                  />
                  <span className="ml-2 text-sm text-gray-700">Có Sân Thượng</span>
                </label>
              </div>
            </div>

            <div className="border-t border-dashed my-6"></div>

            {/* Technical Specs */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-600 mb-2">Loại Móng</label>
                <select 
                  value={inputs.foundationType}
                  onChange={(e) => handleInputChange('foundationType', e.target.value)}
                  className="w-full px-4 py-2 border rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
                >
                  {Object.entries(FOUNDATION_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-600 mb-2">Loại Mái</label>
                <select 
                  value={inputs.roofType}
                  onChange={(e) => handleInputChange('roofType', e.target.value)}
                  className="w-full px-4 py-2 border rounded-lg bg-white focus:ring-2 focus:ring-blue-500"
                >
                   {Object.entries(ROOF_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>
            </div>
            
            <div className="border-t border-dashed my-6"></div>

            {/* Pricing Section */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Coins className="text-yellow-600" size={20} />
                <h2 className="text-lg font-semibold text-gray-800">Đơn Giá (VNĐ/m2)</h2>
              </div>
              
              {/* Construction Prices */}
              <div className="space-y-4 mb-6">
                <h3 className="text-sm font-semibold text-blue-900 border-b pb-1">Chi Phí Xây Dựng</h3>
                <div>
                  <label className="block text-sm font-medium text-gray-600 mb-1">Gói Xây Thô</label>
                  <input 
                    type="number"
                    step="50000"
                    value={inputs.roughPrice}
                    onChange={(e) => handleInputChange('roughPrice', Number(e.target.value))}
                    className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 font-medium text-gray-800"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1">Hoàn Thiện Cơ Bản</label>
                    <input 
                      type="number"
                      step="50000"
                      value={inputs.finishingBasicPrice}
                      onChange={(e) => handleInputChange('finishingBasicPrice', Number(e.target.value))}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1">Hoàn Thiện Cao Cấp</label>
                    <input 
                      type="number"
                      step="50000"
                      value={inputs.finishingPremiumPrice}
                      onChange={(e) => handleInputChange('finishingPremiumPrice', Number(e.target.value))}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                </div>

                <div className="bg-orange-50 p-4 rounded-lg border border-orange-100 mt-2">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="font-medium text-gray-700">Sử dụng gói Cao Cấp?</span>
                    <div className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer" 
                        checked={inputs.usePremiumFinishing}
                        onChange={(e) => handleInputChange('usePremiumFinishing', e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
                    </div>
                  </label>
                  <div className="mt-2 text-sm text-gray-600 flex justify-between">
                    <span>Đơn giá xây dựng:</span>
                    <span className="font-bold text-orange-700">
                      {formatCurrency(inputs.roughPrice + (inputs.usePremiumFinishing ? inputs.finishingPremiumPrice : inputs.finishingBasicPrice))}
                    </span>
                  </div>
                </div>
              </div>

              {/* Design Prices */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-blue-900 border-b pb-1">Chi Phí Thiết Kế</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1">Thiết kế Kiến Trúc</label>
                    <input 
                      type="number"
                      step="10000"
                      value={inputs.architecturePrice}
                      onChange={(e) => handleInputChange('architecturePrice', Number(e.target.value))}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1">Thiết kế Nội Thất</label>
                    <input 
                      type="number"
                      step="10000"
                      value={inputs.interiorPrice}
                      onChange={(e) => handleInputChange('interiorPrice', Number(e.target.value))}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1">Thiết kế Kết Cấu</label>
                    <input 
                      type="number"
                      step="10000"
                      value={inputs.structuralPrice}
                      onChange={(e) => handleInputChange('structuralPrice', Number(e.target.value))}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-1">Thiết kế MEP</label>
                    <input 
                      type="number"
                      step="10000"
                      value={inputs.mepPrice}
                      onChange={(e) => handleInputChange('mepPrice', Number(e.target.value))}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                  </div>
                </div>
                <div className="text-xs text-gray-500 italic mt-2">
                  * MEP & Kết cấu tính theo: Tổng diện tích xây dựng (gồm móng, hầm, mái, sân, thông tầng...). <br/>
                  * Kiến trúc & Nội thất tính theo sàn từ trệt trở lên.
                </div>
              </div>

            </div>

          </div>
        </div>

        {/* RESULTS SECTION */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Main Cost Card */}
          <div className="bg-white rounded-xl shadow-lg overflow-hidden border border-blue-100">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
              <h2 className="text-lg font-medium opacity-90 mb-1">Tổng Mức Đầu Tư Dự Kiến</h2>
              <div className="text-3xl md:text-4xl font-bold tracking-tight">
                {result ? formatCurrency(result.totalProjectCost) : '0 VNĐ'}
              </div>
              <div className="mt-2 text-sm text-blue-100 flex items-center gap-2">
                <Layout size={14} />
                <span>Diện tích quy đổi: {result?.totalConvertedArea.toFixed(2)} m²</span>
                <span className="mx-1">•</span>
                <DollarSign size={14} />
                <span>Bao gồm Xây dựng & Thiết kế</span>
              </div>
            </div>

            {/* Construction Chart & Breakdown */}
            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <Home className="text-blue-600" size={20} />
                <h3 className="font-semibold text-gray-800">1. Dự Toán Chi Phí Xây Dựng</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center mb-8">
                {/* Chart */}
                <div className="flex justify-center">
                   {result && <ConstructionChart data={result.breakdown} />}
                </div>

                {/* Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-gray-500 uppercase bg-gray-50">
                      <tr>
                        <th className="px-3 py-2">Hạng Mục</th>
                        <th className="px-3 py-2 text-center">Hệ Số</th>
                        <th className="px-3 py-2 text-right">Quy Đổi (m²)</th>
                        <th className="px-3 py-2 text-right">Thành Tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {result?.breakdown.map((item, index) => (
                        <tr key={index} className="hover:bg-gray-50">
                          <td className="px-3 py-3 font-medium text-gray-700">
                            {item.name}
                            <div className="text-xs text-gray-400 font-normal">{item.note}</div>
                          </td>
                          <td className="px-3 py-3 text-center text-blue-600 font-medium">
                            {Math.round(item.coefficient * 100)}%
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-gray-800">
                            {item.convertedArea.toFixed(2)}
                          </td>
                          <td className="px-3 py-3 text-right text-gray-800">
                            {formatCurrency(item.cost)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-blue-50">
                        <td className="px-3 py-3 font-bold text-blue-900" colSpan={2}>TỔNG XÂY DỰNG</td>
                        <td className="px-3 py-3 text-right font-bold text-blue-900 text-lg">
                          {result?.totalConvertedArea.toFixed(2)}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-blue-900 text-lg">
                          {result ? formatCurrency(result.constructionCost) : 0}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Design Cost Table */}
              <div className="border-t pt-6">
                <div className="flex items-center gap-2 mb-4">
                  <Ruler className="text-blue-600" size={20} />
                  <h3 className="font-semibold text-gray-800">2. Dự Toán Chi Phí Thiết Kế</h3>
                </div>
                
                <div className="overflow-x-auto bg-gray-50 rounded-lg border border-gray-100">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-gray-500 uppercase bg-gray-100">
                      <tr>
                        <th className="px-3 py-2">Gói Thiết Kế</th>
                        <th className="px-3 py-2 text-right">Diện Tích Tính (m²)</th>
                        <th className="px-3 py-2 text-right">Đơn Giá</th>
                        <th className="px-3 py-2 text-right">Thành Tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {result?.designBreakdown.map((item, index) => (
                        <tr key={index} className="hover:bg-white transition-colors">
                          <td className="px-3 py-3 font-medium text-gray-700">
                            {item.name}
                            <div className="text-xs text-gray-400 font-normal">{item.note}</div>
                          </td>
                          <td className="px-3 py-3 text-right text-gray-800">
                            {item.area.toFixed(2)}
                          </td>
                          <td className="px-3 py-3 text-right text-gray-600">
                            {formatCurrency(item.price)}
                          </td>
                          <td className="px-3 py-3 text-right font-medium text-gray-800">
                            {formatCurrency(item.cost)}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-blue-50/50">
                        <td className="px-3 py-3 font-bold text-blue-900" colSpan={3}>TỔNG THIẾT KẾ</td>
                        <td className="px-3 py-3 text-right font-bold text-blue-900 text-lg">
                          {result ? formatCurrency(result.totalDesignCost) : 0}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          </div>

          {/* AI Consultant Section */}
          <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-xl p-6 border border-indigo-100 shadow-sm relative overflow-hidden">
             {/* Decorative background element */}
            <div className="absolute top-0 right-0 -mt-4 -mr-4 w-24 h-24 bg-purple-200 rounded-full opacity-20 blur-xl"></div>

            <div className="flex items-start justify-between mb-4 relative z-10">
              <div className="flex items-center gap-2 text-indigo-800">
                <Sparkles className="text-indigo-600" size={20} />
                <h3 className="font-bold text-lg">Trợ Lý AI Tư Vấn</h3>
              </div>
              <button 
                onClick={handleConsultAI}
                disabled={isAiLoading || !process.env.API_KEY}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all shadow-sm ${
                  isAiLoading 
                    ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                    : 'bg-white text-indigo-600 hover:bg-indigo-50 border border-indigo-200 hover:shadow-md'
                }`}
              >
                {isAiLoading ? <Loader2 className="animate-spin" size={16}/> : <Sparkles size={16}/>}
                {isAiLoading ? 'Đang phân tích...' : 'Phân tích báo giá'}
              </button>
            </div>

            <div className="bg-white/80 backdrop-blur-sm rounded-lg p-5 text-gray-700 text-sm leading-relaxed border border-white/50 min-h-[100px] relative z-10">
              {!aiAdvice ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-400 py-4 text-center">
                  <p>Bấm nút "Phân tích báo giá" để AI đánh giá chi tiết cấu hình xây dựng này.</p>
                  <p className="text-xs mt-2 opacity-70">(Yêu cầu cấu hình API Key)</p>
                </div>
              ) : (
                <div className="prose prose-sm prose-indigo max-w-none">
                   {/* Simple markdown rendering */}
                   {aiAdvice.split('\n').map((line, i) => (
                     <p key={i} className="mb-2">{line.replace(/\*\*/g, '')}</p> 
                   ))}
                </div>
              )}
            </div>
          </div>

        </div>
      </main>
    </div>
  );
};

export default App;