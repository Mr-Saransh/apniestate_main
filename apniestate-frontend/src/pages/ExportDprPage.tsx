import { Navigate } from 'react-router-dom';

export default function ExportDprPage() {
  return <Navigate to="/dpr?tab=report" replace />;
}
