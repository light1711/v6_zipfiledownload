#pragma once

#include <vector>
#include <complex>
#include <string>

namespace si {

struct Rect {
    double cx, cy;
    double w, h;
};

struct DielectricLayer {
    double z_top;
    double z_bottom;
    double dk;
    double tand;
    double conductivity;
    std::string label;
};

struct FilamentModel {
    std::vector<Rect> signal;
    std::vector<Rect> reference;
    std::vector<DielectricLayer> dielectrics;
    double rho;
    double total_width_m;
};

std::complex<double> internalInductance(const FilamentModel& model, double freq_hz);
double dielectricLossPerMeter(const FilamentModel& model, double freq_hz);
FilamentModel fromJson(const std::string& json);

}  // namespace si
