import React from 'react';
import { 
  Cloud, 
  CloudRain, 
  Sun, 
  CloudLightning, 
  Wind, 
  CloudSun,
  CloudFog,
  Droplets,
  Thermometer
} from 'lucide-react';

interface IconMapperProps {
  iconName: string;
  className?: string;
}

export const IconMapper: React.FC<IconMapperProps> = ({ iconName, className }) => {
  switch (iconName) {
    case 'sun': return <Sun className={className} />;
    case 'cloud': return <Cloud className={className} />;
    case 'cloud-rain': return <CloudRain className={className} />;
    case 'cloud-lightning': return <CloudLightning className={className} />;
    case 'wind': return <Wind className={className} />;
    case 'cloud-sun': return <CloudSun className={className} />;
    case 'cloud-fog': return <CloudFog className={className} />;
    case 'droplets': return <Droplets className={className} />;
    case 'thermometer': return <Thermometer className={className} />;
    default: return <Cloud className={className} />;
  }
};