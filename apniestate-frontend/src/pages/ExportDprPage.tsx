import { Navigate } from 'react-router-dom';

export default function ExportDprPage() {
  return <Navigate to="/progress?tab=dpr&dprView=report" replace />;
}
