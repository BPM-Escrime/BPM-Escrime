// Application web du poste en `--server` (#2578, ADR-0060 lot 5) : entrée `web` (App React avec
// WsClient et BrowserPlatform) et page `/login`. Cible web, sortie dist/web, servie par le serveur
// du poste (src/main/station/stationWeb.ts) sous `/`. Aucun script en ligne (CSP du serveur).
const path = require('path');
const TerserPlugin = require('terser-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

const production = process.env.NODE_ENV === 'production';

module.exports = {
  mode: production ? 'production' : 'development',
  cache: production ? false : { type: 'filesystem', buildDependencies: { config: [__filename] } },
  entry: {
    web: './src/renderer/web/index.tsx',
    login: './src/web/login/login.ts',
  },
  target: 'web',
  devtool: production ? false : 'source-map',
  output: {
    path: path.resolve(__dirname, 'dist/web'),
    publicPath: '/',
    filename: '[name].js',
    chunkFilename: '[name].chunk.js',
    clean: true,
  },
  optimization: {
    // Le build de la CI est en mode development et servi tel quel : hors production, Terser ne
    // fait que retirer les commentaires (après webpack, qui a lu ses commentaires magiques)
    minimize: true,
    minimizer: [
      new TerserPlugin({
        extractComments: false,
        terserOptions: production
          ? { compress: { drop_console: true } }
          : { compress: false, mangle: false, format: { beautify: true, indent_level: 0, comments: false } },
      }),
    ],
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx'],
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@renderer': path.resolve(__dirname, 'src/renderer'),
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: {
          loader: 'ts-loader',
          options: {
            ignoreDiagnostics: [5011, 5103],
            compilerOptions: {
              module: 'esnext',
              moduleResolution: 'bundler',
              declaration: false,
              declarationMap: false,
            },
          },
        },
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: [MiniCssExtractPlugin.loader, 'css-loader'],
      },
      {
        test: /\.(png|svg|jpg|jpeg|gif|ico)$/i,
        type: 'asset/resource',
      },
      {
        test: /\.(woff|woff2|eot|ttf|otf)$/i,
        type: 'asset/resource',
      },
    ],
  },
  plugins: [
    new MiniCssExtractPlugin({ filename: '[name].css' }),
    // Drapeaux SVG (flag-icons) : même chemin relatif que l'écran Electron
    new CopyWebpackPlugin({
      patterns: [{ from: 'src/renderer/assets/flags', to: 'flags' }],
    }),
    new HtmlWebpackPlugin({
      filename: 'index.html',
      template: 'src/web/index.html',
      chunks: ['web'],
      inject: 'body',
      scriptLoading: 'defer',
    }),
    new HtmlWebpackPlugin({
      filename: 'login.html',
      template: 'src/web/login/login.html',
      chunks: ['login'],
      inject: 'body',
      scriptLoading: 'defer',
    }),
  ],
  stats: { warnings: false },
};
